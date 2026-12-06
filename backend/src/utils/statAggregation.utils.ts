export const aggregatePostMatchStats = async (tx: any, match: any, innings: any[]) => {
  const playerStats = await tx.playerMatchStat.findMany({ where: { match_id: match.match_id } });

  for (const pms of playerStats) {
    const battedThisMatch = pms.balls_faced > 0 || pms.runs > 0;
    const existing = await tx.playerStat.findUnique({ where: { player_id: pms.player_id } });
    const newHighest = Math.max(existing?.highest_score ?? 0, battedThisMatch ? pms.runs : 0);

    await tx.playerStat.upsert({
      where: { player_id: pms.player_id },
      create: {
        player_id: pms.player_id,
        matches: 1,
        innings: battedThisMatch ? 1 : 0,
        runs: pms.runs, balls_faced: pms.balls_faced, fours: pms.fours, sixes: pms.sixes,
        highest_score: battedThisMatch ? pms.runs : 0,
        wickets: pms.wickets, balls_bowled: pms.balls_bowled, runs_conceded: pms.runs_conceded, maidens: 0,
        catches: pms.catches, stumpings: pms.stumpings, run_outs: pms.run_outs,
      },
      update: {
        matches: { increment: 1 },
        innings: { increment: battedThisMatch ? 1 : 0 },
        runs: { increment: pms.runs },
        balls_faced: { increment: pms.balls_faced },
        fours: { increment: pms.fours },
        sixes: { increment: pms.sixes },
        highest_score: newHighest,
        wickets: { increment: pms.wickets },
        balls_bowled: { increment: pms.balls_bowled },
        runs_conceded: { increment: pms.runs_conceded },
        catches: { increment: pms.catches },
        stumpings: { increment: pms.stumpings },
        run_outs: { increment: pms.run_outs },
      },
    });
  }

  // Ensure any practice-match squad member who didn't bat/bowl/field still receives +1 match played
  if (match.match_type === "PRACTICE") {
    const recordedIds = new Set(playerStats.map((s: any) => s.player_id));
    const members = await tx.teamMember.findMany({
      where: {
        team_id: { in: [match.team1_id, match.team2_id] },
        status: "ACTIVE",
      },
    });
    for (const m of members) {
      if (recordedIds.has(m.player_id)) continue;
      recordedIds.add(m.player_id);
      await tx.playerStat.upsert({
        where: { player_id: m.player_id },
        create: { player_id: m.player_id, matches: 1 },
        update: { matches: { increment: 1 } },
      });
    }
    return;
  }

  for (const teamId of [match.team1_id, match.team2_id]) {
    const battingInnings = innings.filter((i) => i.batting_team_id === teamId);
    const bowlingInnings = innings.filter((i) => i.bowling_team_id === teamId);

    const runs_scored = battingInnings.reduce((sum, i) => sum + i.total_runs, 0);
    const balls_faced = battingInnings.reduce((sum, i) => sum + i.total_balls, 0);
    const wickets_lost = battingInnings.reduce((sum, i) => sum + i.total_wickets, 0);
    const runs_conceded = bowlingInnings.reduce((sum, i) => sum + i.total_runs, 0);
    const balls_bowled = bowlingInnings.reduce((sum, i) => sum + i.total_balls, 0);
    const wickets_taken = bowlingInnings.reduce((sum, i) => sum + i.total_wickets, 0);

    const teamPlayerStats = await tx.playerMatchStat.findMany({ where: { match_id: match.match_id, team_id: teamId } });
    const catches = teamPlayerStats.reduce((sum: number, s: any) => sum + s.catches, 0);
    const stumpings = teamPlayerStats.reduce((sum: number, s: any) => sum + s.stumpings, 0);
    const run_outs = teamPlayerStats.reduce((sum: number, s: any) => sum + s.run_outs, 0);

    const win = match.winner === teamId;
    const loss = match.result_type !== "TIE" && match.result_type !== "NO_RESULT" && match.winner !== null && match.winner !== teamId;
    const tie = match.result_type === "TIE";
    const noResult = match.result_type === "NO_RESULT";

    await tx.teamStat.upsert({
      where: { team_id: teamId },
      create: {
        team_id: teamId, matches: 1,
        wins: win ? 1 : 0, losses: loss ? 1 : 0, ties: tie ? 1 : 0, no_results: noResult ? 1 : 0,
        runs_scored, balls_faced, wickets_lost, runs_conceded, balls_bowled, wickets_taken,
        catches, stumpings, run_outs,
      },
      update: {
        matches: { increment: 1 },
        wins: { increment: win ? 1 : 0 },
        losses: { increment: loss ? 1 : 0 },
        ties: { increment: tie ? 1 : 0 },
        no_results: { increment: noResult ? 1 : 0 },
        runs_scored: { increment: runs_scored },
        balls_faced: { increment: balls_faced },
        wickets_lost: { increment: wickets_lost },
        runs_conceded: { increment: runs_conceded },
        balls_bowled: { increment: balls_bowled },
        wickets_taken: { increment: wickets_taken },
        catches: { increment: catches },
        stumpings: { increment: stumpings },
        run_outs: { increment: run_outs },
      },
    });
  }
};

export const revertCompletedMatchStats = async (tx: any, match: any, innings: any[]) => {
  const playerStats = await tx.playerMatchStat.findMany({ where: { match_id: match.match_id } });
  const recordedIds = new Set<string>();

  for (const pms of playerStats) {
    recordedIds.add(pms.player_id);
    const existing = await tx.playerStat.findUnique({ where: { player_id: pms.player_id } });
    if (!existing) continue;

    const battedThisMatch = pms.balls_faced > 0 || pms.runs > 0;
    let nextHighest = existing.highest_score;
    if (battedThisMatch && existing.highest_score <= pms.runs) {
      const remaining = await tx.playerMatchStat.findMany({
        where: {
          player_id: pms.player_id,
          match_id: { not: match.match_id },
          match: { status: "COMPLETED" },
        },
        select: { runs: true, balls_faced: true },
      });
      nextHighest = remaining.reduce(
        (max: number, r: any) => (r.balls_faced > 0 || r.runs > 0 ? Math.max(max, r.runs) : max),
        0
      );
    }

    await tx.playerStat.update({
      where: { player_id: pms.player_id },
      data: {
        matches: Math.max(0, existing.matches - 1),
        innings: Math.max(0, existing.innings - (battedThisMatch ? 1 : 0)),
        runs: Math.max(0, existing.runs - pms.runs),
        balls_faced: Math.max(0, existing.balls_faced - pms.balls_faced),
        fours: Math.max(0, existing.fours - pms.fours),
        sixes: Math.max(0, existing.sixes - pms.sixes),
        highest_score: nextHighest,
        wickets: Math.max(0, existing.wickets - pms.wickets),
        balls_bowled: Math.max(0, existing.balls_bowled - pms.balls_bowled),
        runs_conceded: Math.max(0, existing.runs_conceded - pms.runs_conceded),
        catches: Math.max(0, existing.catches - pms.catches),
        stumpings: Math.max(0, existing.stumpings - pms.stumpings),
        run_outs: Math.max(0, existing.run_outs - pms.run_outs),
      },
    });
  }

  if (match.match_type === "PRACTICE") {
    const members = await tx.teamMember.findMany({
      where: {
        team_id: { in: [match.team1_id, match.team2_id] },
        status: "ACTIVE",
      },
    });
    for (const m of members) {
      if (recordedIds.has(m.player_id)) continue;
      recordedIds.add(m.player_id);
      const existing = await tx.playerStat.findUnique({ where: { player_id: m.player_id } });
      if (!existing) continue;
      await tx.playerStat.update({
        where: { player_id: m.player_id },
        data: { matches: Math.max(0, existing.matches - 1) },
      });
    }
    return;
  }

  for (const teamId of [match.team1_id, match.team2_id]) {
    const existingTeamStat = await tx.teamStat.findUnique({ where: { team_id: teamId } });
    if (!existingTeamStat) continue;

    const battingInnings = innings.filter((i) => i.batting_team_id === teamId);
    const bowlingInnings = innings.filter((i) => i.bowling_team_id === teamId);

    const runs_scored = battingInnings.reduce((sum, i) => sum + i.total_runs, 0);
    const balls_faced = battingInnings.reduce((sum, i) => sum + i.total_balls, 0);
    const wickets_lost = battingInnings.reduce((sum, i) => sum + i.total_wickets, 0);
    const runs_conceded = bowlingInnings.reduce((sum, i) => sum + i.total_runs, 0);
    const balls_bowled = bowlingInnings.reduce((sum, i) => sum + i.total_balls, 0);
    const wickets_taken = bowlingInnings.reduce((sum, i) => sum + i.total_wickets, 0);

    const teamPlayerStats = playerStats.filter((s: any) => s.team_id === teamId);
    const catches = teamPlayerStats.reduce((sum: number, s: any) => sum + s.catches, 0);
    const stumpings = teamPlayerStats.reduce((sum: number, s: any) => sum + s.stumpings, 0);
    const run_outs = teamPlayerStats.reduce((sum: number, s: any) => sum + s.run_outs, 0);

    const win = match.winner === teamId;
    const loss =
      match.result_type !== "TIE" &&
      match.result_type !== "NO_RESULT" &&
      match.winner !== null &&
      match.winner !== teamId;
    const tie = match.result_type === "TIE";
    const noResult = match.result_type === "NO_RESULT";

    await tx.teamStat.update({
      where: { team_id: teamId },
      data: {
        matches: Math.max(0, existingTeamStat.matches - 1),
        wins: Math.max(0, existingTeamStat.wins - (win ? 1 : 0)),
        losses: Math.max(0, existingTeamStat.losses - (loss ? 1 : 0)),
        ties: Math.max(0, existingTeamStat.ties - (tie ? 1 : 0)),
        no_results: Math.max(0, existingTeamStat.no_results - (noResult ? 1 : 0)),
        runs_scored: Math.max(0, existingTeamStat.runs_scored - runs_scored),
        balls_faced: Math.max(0, existingTeamStat.balls_faced - balls_faced),
        wickets_lost: Math.max(0, existingTeamStat.wickets_lost - wickets_lost),
        runs_conceded: Math.max(0, existingTeamStat.runs_conceded - runs_conceded),
        balls_bowled: Math.max(0, existingTeamStat.balls_bowled - balls_bowled),
        wickets_taken: Math.max(0, existingTeamStat.wickets_taken - wickets_taken),
        catches: Math.max(0, existingTeamStat.catches - catches),
        stumpings: Math.max(0, existingTeamStat.stumpings - stumpings),
        run_outs: Math.max(0, existingTeamStat.run_outs - run_outs),
      },
    });
  }
};