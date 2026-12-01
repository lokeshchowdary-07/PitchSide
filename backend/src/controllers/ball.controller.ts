import { Request, Response } from "express";
import prisma from "../prisma";
import { getIO } from "../socket";
import { undoBallQuerySchema } from "../validators/ball.validator";

export const scoreBall = async (req: Request, res: Response) => {
  try {
    const match = (req as any).match; // attached by requireCaptainOfMatch
    const {
      innings_id, striker_id, non_striker_id, bowler_id,
      runs, extra_type, is_wicket, dismissal_type, dismissed_player_id, fielder_id,
    } = req.body;

    if (match.status !== "LIVE") {
      return res.status(400).json({ message: `Match is ${match.status}, not LIVE.` });
    }

    const innings = await prisma.inningStat.findUnique({ where: { innings_id } });
    if (!innings || innings.match_id !== match.match_id) {
      return res.status(404).json({ message: "Innings not found for this match." });
    }
    if (innings.status !== "IN_PROGRESS") {
      return res.status(400).json({ message: "This innings has already ended." });
    }

    // Squad validation — striker/non-striker on the batting team, bowler/fielder on the bowling team
    const battingMembers = await prisma.teamMember.findMany({
      where: { team_id: innings.batting_team_id, player_id: { in: [striker_id, non_striker_id] }, status: "ACTIVE" },
    });
    if (battingMembers.length !== 2) {
      return res.status(400).json({ message: "Striker and non-striker must both be active members of the batting team." });
    }

    const bowlingIds = Array.from(
      new Set([bowler_id, fielder_id].filter(Boolean))
    );
    const bowlingMembers = await prisma.teamMember.findMany({
      where: { team_id: innings.bowling_team_id, player_id: { in: bowlingIds }, status: "ACTIVE" },
    });
    if (bowlingMembers.length !== bowlingIds.length) {
      return res.status(400).json({ message: "Bowler/fielder must be active members of the bowling team." });
    }

    if (is_wicket && dismissed_player_id !== striker_id && dismissed_player_id !== non_striker_id) {
      return res.status(400).json({ message: "dismissed_player_id must be the striker or non-striker." });
    }

    // Extras logic
    const is_wide = extra_type === "WIDE";
    const is_noball = extra_type === "NOBALL";
    const is_penalty = extra_type === "PENALTY";
    const is_bye = extra_type === "BYE";
    const is_legbye = extra_type === "LEGBYE";
    const is_legal_delivery = !is_wide && !is_noball;
    const countsAsBallFaced = !is_wide;

    const batsmen_runs = (!extra_type || is_noball) ? runs : 0;
    const extra_runs = is_wide || is_noball ? 1 + (is_noball ? 0 : runs) : (is_bye || is_legbye || is_penalty ? runs : 0);

    const result = await prisma.$transaction(async (tx) => {
      // Over/ball number derived inside transaction to prevent race conditions under concurrency
      const legalBallsSoFar = await tx.ball.count({ where: { innings_id, is_legal_delivery: true } });
      const over_no = Math.floor(legalBallsSoFar / 6);
      const ball_no = (legalBallsSoFar % 6) + 1;

      // Free hit check: propagates from previous delivery; if previous was free hit & illegal (wide/no-ball), free hit carries over!
      const previousBall = await tx.ball.findFirst({ where: { innings_id }, orderBy: { created_at: "desc" } });
      const is_freehit = previousBall
        ? previousBall.is_noball || (previousBall.is_freehit && !previousBall.is_legal_delivery)
        : false;

      if (is_freehit && is_wicket && ["BOWLED", "CAUGHT", "LBW", "STUMPED", "HIT_WICKET"].includes(dismissal_type ?? "")) {
        throw new Error(`Batsman cannot be ${dismissal_type} on a Free Hit delivery.`);
      }

      const ball = await tx.ball.create({
        data: {
          match_id: match.match_id, innings_id, over_no, ball_no,
          striker_id, non_striker_id, bowler_id,
          is_wicket, dismissal_type, fielder_id, dismissed_player_id,
          is_legal_delivery, batsmen_runs, extra_type, extra_runs,
          is_noball, is_wide, is_penalty, is_freehit,
        },
      });

      const inningsUpdateData: any = {
        total_runs: { increment: batsmen_runs + extra_runs },
        total_wickets: { increment: is_wicket ? 1 : 0 },
        total_balls: { increment: is_legal_delivery ? 1 : 0 },
        total_extras: { increment: extra_type ? extra_runs : 0 },
      };
      if (is_wide) inningsUpdateData.wides = { increment: extra_runs };
      if (is_noball) inningsUpdateData.no_balls = { increment: extra_runs };
      if (is_bye) inningsUpdateData.byes = { increment: extra_runs };
      if (is_legbye) inningsUpdateData.leg_byes = { increment: extra_runs };
      if (is_penalty) inningsUpdateData.penalty_runs = { increment: extra_runs };

      const updatedInnings = await tx.inningStat.update({ where: { innings_id }, data: inningsUpdateData });

      const strikerStat = await tx.playerMatchStat.upsert({
        where: { match_id_player_id: { match_id: match.match_id, player_id: striker_id } },
        create: {
          match_id: match.match_id, player_id: striker_id, team_id: innings.batting_team_id,
          runs: batsmen_runs, balls_faced: countsAsBallFaced ? 1 : 0,
          fours: batsmen_runs === 4 ? 1 : 0, sixes: batsmen_runs === 6 ? 1 : 0,
        },
        update: {
          runs: { increment: batsmen_runs },
          balls_faced: { increment: countsAsBallFaced ? 1 : 0 },
          fours: { increment: batsmen_runs === 4 ? 1 : 0 },
          sixes: { increment: batsmen_runs === 6 ? 1 : 0 },
        },
      });

      // Ensure non-striker has a row too
      await tx.playerMatchStat.upsert({
        where: { match_id_player_id: { match_id: match.match_id, player_id: non_striker_id } },
        create: { match_id: match.match_id, player_id: non_striker_id, team_id: innings.batting_team_id },
        update: {},
      });

      const runsConcededToBowler = (is_bye || is_legbye || is_penalty) ? 0 : batsmen_runs + extra_runs;
      const wicketCreditsBowler = is_wicket && dismissal_type !== "RUN_OUT" && dismissal_type !== "RETIRED_OUT";
      let bowlerStat = await tx.playerMatchStat.upsert({
        where: { match_id_player_id: { match_id: match.match_id, player_id: bowler_id } },
        create: {
          match_id: match.match_id, player_id: bowler_id, team_id: innings.bowling_team_id,
          balls_bowled: is_legal_delivery ? 1 : 0, runs_conceded: runsConcededToBowler,
          wickets: wicketCreditsBowler ? 1 : 0,
        },
        update: {
          balls_bowled: { increment: is_legal_delivery ? 1 : 0 },
          runs_conceded: { increment: runsConcededToBowler },
          wickets: { increment: wicketCreditsBowler ? 1 : 0 },
        },
      });

      let fielderStat = null;
      if (is_wicket && fielder_id) {
        const field =
          dismissal_type === "CAUGHT" ? "catches" :
            dismissal_type === "STUMPED" ? "stumpings" :
              dismissal_type === "RUN_OUT" ? "run_outs" : null;

        if (field) {
          fielderStat = await tx.playerMatchStat.upsert({
            where: { match_id_player_id: { match_id: match.match_id, player_id: fielder_id } },
            create: { match_id: match.match_id, player_id: fielder_id, team_id: innings.bowling_team_id, [field]: 1 },
            update: { [field]: { increment: 1 } },
          });

          // Caught & Bowled: ensure bowler stat reflects the catch in response
          if (fielder_id === bowler_id && field === "catches") {
            bowlerStat = fielderStat;
          }
        }
      }

      // Auto-close innings:
      // In formal matches, standard 11 players = 10 wickets for all out.
      // In practice matches, dynamic active squad size = squadSize - 1.
      let allOut = false;
      if (match.match_type === "FORMAL") {
        allOut = updatedInnings.total_wickets >= 10;
      } else {
        const squadSize = await tx.teamMember.count({ where: { team_id: innings.batting_team_id, status: "ACTIVE" } });
        allOut = squadSize > 1 ? updatedInnings.total_wickets >= squadSize - 1 : false;
      }

      const oversComplete = updatedInnings.total_balls >= match.overs * 6;

      // Check if target is chased down in 2nd innings
      let targetReached = false;
      if (innings.innings_number === 2) {
        const firstInnings = await tx.inningStat.findFirst({
          where: { match_id: match.match_id, innings_number: 1 },
        });
        if (firstInnings && updatedInnings.total_runs > firstInnings.total_runs) {
          targetReached = true;
        }
      }

      const inningsClosed = allOut || oversComplete || targetReached;
      if (inningsClosed) {
        await tx.inningStat.update({ where: { innings_id }, data: { status: "COMPLETED" } });
      }

      return {
        ball,
        innings: updatedInnings,
        inningsClosed,
        targetReached,
        over_no,
        ball_no,
        batsmen_runs,
        strikerStat,
        bowlerStat,
        fielderStat,
      };
    });

    // Strike rotation logic
    const oversJustCompleted = is_legal_delivery && result.innings.total_balls % 6 === 0;
    const runsRunThisBall = is_bye || is_legbye ? extra_runs : batsmen_runs;
    const strikeShouldSwap = is_wicket
      ? false // on wicket, next ball depends on incoming batsman
      : (runsRunThisBall % 2 === 1) !== oversJustCompleted;

    const livePayload = {
      innings_id,
      total_runs: result.innings.total_runs,
      total_wickets: result.innings.total_wickets,
      overs: `${Math.floor(result.innings.total_balls / 6)}.${result.innings.total_balls % 6}`,
      last_ball: {
        over_no: result.over_no,
        ball_no: result.ball_no,
        runs: result.batsmen_runs,
        extra_type,
        is_wicket,
      },
      striker: result.strikerStat,
      bowler: result.bowlerStat,
      fielder: result.fielderStat,
      strikeShouldSwap,
      oversJustCompleted,
      inningsClosed: result.inningsClosed,
      targetReached: result.targetReached,
    };

    getIO().to(`match:${match.match_id}`).emit("ball_scored", livePayload);

    return res.status(201).json({ message: "Ball recorded.", ...result, ...livePayload });
  } catch (error: any) {
    console.error("scoreBall error:", error);
    return res.status(error.message?.includes("Free Hit") ? 400 : 500).json({
      message: error.message ?? "Internal server error.",
    });
  }
};

export const undoLastBall = async (req: Request, res: Response) => {
  try {
    const match = (req as any).match; // attached by requireCaptainOfMatch

    if (match.status !== "LIVE") {
      return res.status(400).json({ message: `Cannot undo a ball when match is ${match.status}.` });
    }

    const queryResult = undoBallQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json({
        message: "Validation failed",
        details: queryResult.error.flatten().fieldErrors,
      });
    }

    const { innings_id } = queryResult.data;

    const allInnings = await prisma.inningStat.findMany({
      where: { match_id: match.match_id },
      orderBy: { innings_number: "desc" },
    });

    if (allInnings.length === 0) {
      return res.status(404).json({ message: "No innings found for this match." });
    }

    const latestInnings = allInnings[0];
    let targetInnings = latestInnings;

    if (innings_id) {
      const requested = allInnings.find((i) => i.innings_id === innings_id);
      if (!requested) {
        return res.status(404).json({ message: "Innings not found for this match." });
      }
      if (requested.innings_id !== latestInnings.innings_id) {
        return res.status(400).json({
          message: "Cannot undo a ball from a previous innings after the next innings has started.",
        });
      }
      targetInnings = requested;
    }

    const result = await prisma.$transaction(async (tx) => {
      const lastBall = await tx.ball.findFirst({
        where: { innings_id: targetInnings.innings_id },
        orderBy: [{ created_at: "desc" }, { over_no: "desc" }, { ball_no: "desc" }],
      });

      if (!lastBall) {
        const err: any = new Error("No balls recorded to undo in this innings.");
        err.status = 404;
        throw err;
      }

      // Guard against concurrent double-undo requests
      const deleted = await tx.ball.deleteMany({
        where: { ball_id: lastBall.ball_id },
      });
      if (deleted.count === 0) {
        const err: any = new Error("Ball was already undone.");
        err.status = 409;
        throw err;
      }

      const is_wide = lastBall.is_wide;
      const is_noball = lastBall.is_noball;
      const is_penalty = lastBall.is_penalty;
      const is_bye = lastBall.extra_type === "BYE";
      const is_legbye = lastBall.extra_type === "LEGBYE";
      const is_legal_delivery = lastBall.is_legal_delivery;
      const countsAsBallFaced = !is_wide;

      const inningsUpdateData: any = {
        total_runs: { decrement: lastBall.batsmen_runs + lastBall.extra_runs },
        total_wickets: { decrement: lastBall.is_wicket ? 1 : 0 },
        total_balls: { decrement: is_legal_delivery ? 1 : 0 },
        total_extras: { decrement: lastBall.extra_type ? lastBall.extra_runs : 0 },
      };
      if (is_wide) inningsUpdateData.wides = { decrement: lastBall.extra_runs };
      if (is_noball) inningsUpdateData.no_balls = { decrement: lastBall.extra_runs };
      if (is_bye) inningsUpdateData.byes = { decrement: lastBall.extra_runs };
      if (is_legbye) inningsUpdateData.leg_byes = { decrement: lastBall.extra_runs };
      if (is_penalty) inningsUpdateData.penalty_runs = { decrement: lastBall.extra_runs };
      if (targetInnings.status === "COMPLETED") {
        inningsUpdateData.status = "IN_PROGRESS";
      }

      const updatedInnings = await tx.inningStat.update({
        where: { innings_id: targetInnings.innings_id },
        data: inningsUpdateData,
      });

      const strikerStat = await tx.playerMatchStat.update({
        where: { match_id_player_id: { match_id: match.match_id, player_id: lastBall.striker_id } },
        data: {
          runs: { decrement: lastBall.batsmen_runs },
          balls_faced: { decrement: countsAsBallFaced ? 1 : 0 },
          fours: { decrement: lastBall.batsmen_runs === 4 ? 1 : 0 },
          sixes: { decrement: lastBall.batsmen_runs === 6 ? 1 : 0 },
        },
      });

      const runsConcededToBowler = (is_bye || is_legbye || is_penalty)
        ? 0
        : lastBall.batsmen_runs + lastBall.extra_runs;
      const wicketCreditsBowler =
        lastBall.is_wicket &&
        lastBall.dismissal_type !== "RUN_OUT" &&
        lastBall.dismissal_type !== "RETIRED_OUT";

      let bowlerStat = await tx.playerMatchStat.update({
        where: { match_id_player_id: { match_id: match.match_id, player_id: lastBall.bowler_id } },
        data: {
          balls_bowled: { decrement: is_legal_delivery ? 1 : 0 },
          runs_conceded: { decrement: runsConcededToBowler },
          wickets: { decrement: wicketCreditsBowler ? 1 : 0 },
        },
      });

      let fielderStat = null;
      if (lastBall.is_wicket && lastBall.fielder_id) {
        const field =
          lastBall.dismissal_type === "CAUGHT" ? "catches" :
            lastBall.dismissal_type === "STUMPED" ? "stumpings" :
              lastBall.dismissal_type === "RUN_OUT" ? "run_outs" : null;

        if (field) {
          fielderStat = await tx.playerMatchStat.update({
            where: { match_id_player_id: { match_id: match.match_id, player_id: lastBall.fielder_id } },
            data: { [field]: { decrement: 1 } },
          });

          if (lastBall.fielder_id === lastBall.bowler_id && field === "catches") {
            bowlerStat = fielderStat;
          }
        }
      }

      const newLastBall = await tx.ball.findFirst({
        where: { innings_id: targetInnings.innings_id },
        orderBy: [{ created_at: "desc" }, { over_no: "desc" }, { ball_no: "desc" }],
      });

      const nextBallIsFreehit = newLastBall
        ? newLastBall.is_noball || (newLastBall.is_freehit && !newLastBall.is_legal_delivery)
        : false;

      return {
        undoneBall: lastBall,
        innings: updatedInnings,
        reopened: targetInnings.status === "COMPLETED",
        newLastBall,
        nextBallIsFreehit,
        strikerStat,
        bowlerStat,
        fielderStat,
      };
    });

    const undoPayload = {
      innings_id: targetInnings.innings_id,
      undone_ball_id: result.undoneBall.ball_id,
      total_runs: result.innings.total_runs,
      total_wickets: result.innings.total_wickets,
      overs: `${Math.floor(result.innings.total_balls / 6)}.${result.innings.total_balls % 6}`,
      innings_status: result.innings.status,
      reopened: result.reopened,
      is_freehit: result.nextBallIsFreehit,
      last_ball: result.newLastBall
        ? {
            over_no: result.newLastBall.over_no,
            ball_no: result.newLastBall.ball_no,
            runs: result.newLastBall.batsmen_runs,
            extra_type: result.newLastBall.extra_type,
            is_wicket: result.newLastBall.is_wicket,
          }
        : null,
      striker: result.strikerStat,
      bowler: result.bowlerStat,
      fielder: result.fielderStat,
    };

    getIO().to(`match:${match.match_id}`).emit("ball_undone", undoPayload);

    return res.status(200).json({ message: "Last ball undone.", ...result, ...undoPayload });
  } catch (error: any) {
    console.error("undoLastBall error:", error);
    const status = error.status ?? 500;
    return res.status(status).json({
      message: status !== 500 ? error.message : "Internal server error.",
    });
  }
};
