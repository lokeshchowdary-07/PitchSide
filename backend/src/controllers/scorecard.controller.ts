import { Request, Response } from "express";
import prisma from "../prisma";

export const getScorecard = async (req: Request, res: Response) => {
  try {
    const matchId = req.params.matchId as string;

    const match = await prisma.match.findUnique({
      where: { match_id: matchId },
      include: { team1: true, team2: true },
    });
    if (!match) {
      return res.status(404).json({ message: "Match not found." });
    }

    const innings = await prisma.inningStat.findMany({
      where: { match_id: matchId },
      orderBy: { innings_number: "asc" },
      include: { batting_team: true, bowling_team: true },
    });

    // Single query for all player stats + balls in this match (supports multi-team/joker players per innings)
    const [allStats, allBalls] = await Promise.all([
      prisma.playerMatchStat.findMany({
        where: { match_id: matchId },
        include: { player: true },
      }),
      prisma.ball.findMany({
        where: { match_id: matchId },
        orderBy: [{ created_at: "asc" }, { over_no: "asc" }, { ball_no: "asc" }],
        include: {
          striker: true,
          bowler: true,
          fielder: true,
          dismissed_player: true,
        },
      }),
    ]);

    const wicketBalls = allBalls.filter((b) => b.is_wicket);

    const scorecard = innings.map((inn) => {
      const innBalls = allBalls.filter((b) => b.innings_id === inn.innings_id);

      let battingCard: any[];
      let bowlingCard: any[];

      const snapshot = inn.scorecard_data as { batting?: any[]; bowling?: any[] } | null;

      if (snapshot && Array.isArray(snapshot.batting) && Array.isArray(snapshot.bowling)) {
        battingCard = snapshot.batting;
        bowlingCard = snapshot.bowling;
      } else if (innBalls.length > 0) {
        const batMap = new Map<
          string,
          { player_id: string; player_name: string; runs: number; balls_faced: number; fours: number; sixes: number }
        >();
        const bowlMap = new Map<
          string,
          { player_id: string; player_name: string; balls_bowled: number; runs_conceded: number; wickets: number }
        >();

        for (const b of innBalls) {
          let bat = batMap.get(b.striker_id);
          if (!bat) {
            bat = {
              player_id: b.striker_id,
              player_name: b.striker.player_name,
              runs: 0,
              balls_faced: 0,
              fours: 0,
              sixes: 0,
            };
            batMap.set(b.striker_id, bat);
          }
          if (!b.extra_type || b.is_noball) {
            bat.runs += b.batsmen_runs;
            if (b.batsmen_runs === 4) bat.fours += 1;
            if (b.batsmen_runs === 6) bat.sixes += 1;
          }
          if (!b.is_wide) {
            bat.balls_faced += 1;
          }

          if (b.is_wicket && b.dismissed_player_id && b.dismissed_player && !batMap.has(b.dismissed_player_id)) {
            batMap.set(b.dismissed_player_id, {
              player_id: b.dismissed_player_id,
              player_name: b.dismissed_player.player_name,
              runs: 0,
              balls_faced: 0,
              fours: 0,
              sixes: 0,
            });
          }

          let bowl = bowlMap.get(b.bowler_id);
          if (!bowl) {
            bowl = {
              player_id: b.bowler_id,
              player_name: b.bowler.player_name,
              balls_bowled: 0,
              runs_conceded: 0,
              wickets: 0,
            };
            bowlMap.set(b.bowler_id, bowl);
          }
          if (b.is_legal_delivery) {
            bowl.balls_bowled += 1;
          }
          if (b.extra_type !== "BYE" && b.extra_type !== "LEGBYE" && b.extra_type !== "PENALTY") {
            bowl.runs_conceded += b.batsmen_runs + b.extra_runs;
          }
          if (b.is_wicket && b.dismissal_type !== "RUN_OUT" && b.dismissal_type !== "RETIRED_OUT") {
            bowl.wickets += 1;
          }
        }

        battingCard = Array.from(batMap.values())
          .map((s) => {
            const dismissal = wicketBalls.find(
              (b) => b.innings_id === inn.innings_id && b.dismissed_player_id === s.player_id
            );
            return {
              player_id: s.player_id,
              player_name: s.player_name,
              runs: s.runs,
              balls_faced: s.balls_faced,
              fours: s.fours,
              sixes: s.sixes,
              strike_rate: s.balls_faced > 0 ? +((s.runs / s.balls_faced) * 100).toFixed(2) : 0,
              is_out: !!dismissal,
              dismissal_type: dismissal?.dismissal_type ?? (inn.status === "COMPLETED" ? "not out" : "batting"),
              bowler_name: dismissal?.bowler?.player_name ?? null,
              fielder_name: dismissal?.fielder?.player_name ?? null,
            };
          })
          .filter((s) => s.balls_faced > 0 || s.runs > 0 || s.is_out);

        bowlingCard = Array.from(bowlMap.values())
          .filter((s) => s.balls_bowled > 0 || s.wickets > 0 || s.runs_conceded > 0)
          .map((s) => ({
            player_id: s.player_id,
            player_name: s.player_name,
            overs: `${Math.floor(s.balls_bowled / 6)}.${s.balls_bowled % 6}`,
            runs_conceded: s.runs_conceded,
            wickets: s.wickets,
            economy: s.balls_bowled > 0 ? +((s.runs_conceded / (s.balls_bowled / 6)).toFixed(2)) : 0,
          }));
      } else {
        battingCard = allStats
          .filter((s) => s.team_id === inn.batting_team_id && (s.balls_faced > 0 || s.runs > 0))
          .map((s) => {
            const dismissal = wicketBalls.find(
              (b) => b.innings_id === inn.innings_id && b.dismissed_player_id === s.player_id
            );
            return {
              player_id: s.player_id,
              player_name: s.player.player_name,
              runs: s.runs,
              balls_faced: s.balls_faced,
              fours: s.fours,
              sixes: s.sixes,
              strike_rate: s.balls_faced > 0 ? +((s.runs / s.balls_faced) * 100).toFixed(2) : 0,
              is_out: !!dismissal,
              dismissal_type: dismissal?.dismissal_type ?? (inn.status === "COMPLETED" ? "not out" : "batting"),
              bowler_name: dismissal?.bowler?.player_name ?? null,
              fielder_name: dismissal?.fielder?.player_name ?? null,
            };
          });

        bowlingCard = allStats
          .filter((s) => s.team_id === inn.bowling_team_id && s.balls_bowled > 0)
          .map((s) => ({
            player_id: s.player_id,
            player_name: s.player.player_name,
            overs: `${Math.floor(s.balls_bowled / 6)}.${s.balls_bowled % 6}`,
            runs_conceded: s.runs_conceded,
            wickets: s.wickets,
            economy: s.balls_bowled > 0 ? +((s.runs_conceded / (s.balls_bowled / 6)).toFixed(2)) : 0,
          }));
      }

      return {
        innings_id: inn.innings_id,
        innings_number: inn.innings_number,
        status: inn.status,
        batting_team: inn.batting_team.team_name,
        bowling_team: inn.bowling_team.team_name,
        total_runs: inn.total_runs,
        total_wickets: inn.total_wickets,
        overs: `${Math.floor(inn.total_balls / 6)}.${inn.total_balls % 6}`,
        extras: {
          total: inn.total_extras,
          byes: inn.byes,
          leg_byes: inn.leg_byes,
          wides: inn.wides,
          no_balls: inn.no_balls,
          penalty: inn.penalty_runs,
        },
        batting: battingCard,
        bowling: bowlingCard,
      };
    });

    return res.status(200).json({
      match_id: match.match_id,
      match_type: match.match_type,
      status: match.status,
      team1: match.team1.team_name,
      team2: match.team2.team_name,
      result_type: match.result_type,
      result_margin: match.result_margin,
      winner: match.winner,
      innings: scorecard,
    });
  } catch (error) {
    console.error("getScorecard error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const getLiveState = async (req: Request, res: Response) => {
  try {
    const matchId = req.params.matchId as string;

    const match = await prisma.match.findUnique({ where: { match_id: matchId } });
    if (!match) {
      return res.status(404).json({ message: "Match not found." });
    }

    const innings = await prisma.inningStat.findFirst({
      where: { match_id: matchId, status: "IN_PROGRESS" },
      orderBy: { innings_number: "desc" },
    });

    if (!innings) {
      return res.status(200).json({ match_status: match.status, message: "No innings currently in progress." });
    }

    const lastBall = await prisma.ball.findFirst({
      where: { innings_id: innings.innings_id },
      orderBy: [{ created_at: "desc" }, { over_no: "desc" }, { ball_no: "desc" }],
    });

    if (!lastBall) {
      return res.status(200).json({
        match_status: match.status,
        innings_id: innings.innings_id,
        total_runs: innings.total_runs,
        total_wickets: innings.total_wickets,
        overs: "0.0",
        message: "Innings hasn't started yet.",
      });
    }

    const relevantIds = [lastBall.striker_id, lastBall.non_striker_id, lastBall.bowler_id];
    const stats = await prisma.playerMatchStat.findMany({
      where: { match_id: matchId, player_id: { in: relevantIds } },
      include: { player: true },
    });

    const find = (id: string) => {
      const s = stats.find((x) => x.player_id === id);
      return s ? {
        player_id: s.player_id,
        name: s.player.player_name,
        runs: s.runs,
        balls_faced: s.balls_faced,
        fours: s.fours,
        sixes: s.sixes,
        wickets: s.wickets,
        runs_conceded: s.runs_conceded,
        balls_bowled: s.balls_bowled,
      } : null;
    };

    const isLegal = lastBall.is_legal_delivery;
    const oversJustCompleted = isLegal && innings.total_balls % 6 === 0;
    const runsRunThisBall = (lastBall.extra_type === "BYE" || lastBall.extra_type === "LEGBYE")
      ? lastBall.extra_runs
      : lastBall.batsmen_runs;

    const strikeShouldSwap = lastBall.is_wicket
      ? false
      : (runsRunThisBall % 2 === 1) !== oversJustCompleted;

    const currentStrikerId = strikeShouldSwap ? lastBall.non_striker_id : lastBall.striker_id;
    const currentNonStrikerId = strikeShouldSwap ? lastBall.striker_id : lastBall.non_striker_id;

    return res.status(200).json({
      match_status: match.status,
      match_type: match.match_type,
      innings_id: innings.innings_id,
      total_runs: innings.total_runs,
      total_wickets: innings.total_wickets,
      overs: `${Math.floor(innings.total_balls / 6)}.${innings.total_balls % 6}`,
      extras: innings.total_extras,
      current_striker: find(currentStrikerId),
      current_non_striker: find(currentNonStrikerId),
      bowler: find(lastBall.bowler_id),
      last_ball: {
        over_no: lastBall.over_no,
        ball_no: lastBall.ball_no,
        runs: lastBall.batsmen_runs,
        extra_type: lastBall.extra_type,
        is_wicket: lastBall.is_wicket,
        dismissed_player_id: lastBall.dismissed_player_id,
      },
    });
  } catch (error) {
    console.error("getLiveState error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};
