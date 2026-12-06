import { Request, Response } from "express";
import prisma from "../prisma";

const VALID_ROLES = new Set(["BATSMAN", "BOWLER", "ALL_ROUNDER", "WICKET_KEEPER"]);

const formatPlayerWithMeta = async (player: any) => {
  if (!player) return null;

  const [matchStats, teamMemberships] = await Promise.all([
    prisma.playerMatchStat.findMany({
      where: { player_id: player.player_id },
      include: {
        team: { select: { team_id: true, team_name: true } },
        match: {
          include: {
            team1: { select: { team_id: true, team_name: true } },
            team2: { select: { team_id: true, team_name: true } },
          },
        },
      },
      orderBy: { match: { scheduled_time: "desc" } },
      take: 25,
    }),
    prisma.teamMember.findMany({
      where: {
        player_id: player.player_id,
        status: "ACTIVE",
        team: { is_archived: false, is_temporary: false },
      },
      include: {
        team: { select: { team_id: true, team_name: true } },
      },
    }),
  ]);

  const recent_matches = matchStats.map((ms) => ({
    match_id: ms.match_id,
    match_type: ms.match.match_type,
    match_format: ms.match.match_format,
    status: ms.match.status,
    scheduled_time: ms.match.scheduled_time,
    team_id: ms.team_id,
    team_name: ms.team.team_name,
    team1_name: ms.match.team1.team_name,
    team2_name: ms.match.team2.team_name,
    runs: ms.runs,
    balls_faced: ms.balls_faced,
    fours: ms.fours,
    sixes: ms.sixes,
    wickets: ms.wickets,
    balls_bowled: ms.balls_bowled,
    runs_conceded: ms.runs_conceded,
    catches: ms.catches,
    stumpings: ms.stumpings,
    run_outs: ms.run_outs,
  }));

  const teams = teamMemberships.map((tm) => ({
    team_id: tm.team.team_id,
    team_name: tm.team.team_name,
    role_team: tm.role_team,
  }));

  return {
    ...player,
    is_guest: player.user_id === null,
    teams,
    recent_matches,
  };
};

export interface ClaimGuestInput {
  guest_player_id: string;
  player_name?: string;
  player_role?: any;
  specialization?: string;
  batting_style?: any;
  bowling_style?: any;
}

export const claimGuestProfileInTx = async (tx: any, userId: string, payload: ClaimGuestInput) => {
  const guest = await tx.player_profile.findUnique({
    where: { player_id: payload.guest_player_id },
    include: { player_stat: true },
  });

  if (!guest) {
    const err: any = new Error("Guest player profile not found.");
    err.status = 404;
    throw err;
  }

  if (guest.user_id !== null) {
    const err: any = new Error("This player profile has already been claimed by a registered user.");
    err.status = 409;
    throw err;
  }

  const existing = await tx.player_profile.findUnique({
    where: { user_id: userId },
    include: { player_stat: true },
  });

  // Case 1: User has no player_profile yet -> bind user_id directly to the guest profile
  if (!existing) {
    await tx.playerStat.upsert({
      where: { player_id: guest.player_id },
      create: { player_id: guest.player_id },
      update: {},
    });

    if (payload.player_name) {
      await tx.user.update({
        where: { user_id: userId },
        data: { name: payload.player_name },
      });
    }

    const updated = await tx.player_profile.update({
      where: { player_id: guest.player_id },
      data: {
        user_id: userId,
        ...(payload.player_name ? { player_name: payload.player_name } : {}),
        ...(payload.player_role ? { player_role: payload.player_role } : {}),
        ...(payload.specialization !== undefined ? { specialization: payload.specialization } : {}),
        ...(payload.batting_style ? { batting_style: payload.batting_style } : {}),
        ...(payload.bowling_style ? { bowling_style: payload.bowling_style } : {}),
      },
      include: { player_stat: true },
    });

    return { mode: "claimed" as const, player: updated };
  }

  // Case 2: User already has a registered player_profile -> atomically merge guest stats & records
  const liveMatchWithGuest = await tx.match.findFirst({
    where: {
      status: "LIVE",
      OR: [
        { team1: { team_members: { some: { player_id: guest.player_id, status: "ACTIVE" } } } },
        { team2: { team_members: { some: { player_id: guest.player_id, status: "ACTIVE" } } } },
      ],
    },
    select: { match_id: true },
  });
  if (liveMatchWithGuest) {
    const err: any = new Error(
      "Cannot merge a guest player into an existing profile while that guest is in a LIVE match."
    );
    err.status = 409;
    throw err;
  }

  const [myMatchStats, guestMatchStats] = await Promise.all([
    tx.playerMatchStat.findMany({ where: { player_id: existing.player_id }, select: { match_id: true } }),
    tx.playerMatchStat.findMany({ where: { player_id: guest.player_id }, select: { match_id: true } }),
  ]);
  const myMatchIds = new Set(myMatchStats.map((m: any) => m.match_id));
  if (guestMatchStats.some((g: any) => myMatchIds.has(g.match_id))) {
    const err: any = new Error(
      "Cannot merge guest stats because both profiles appeared in the same match."
    );
    err.status = 409;
    throw err;
  }

  // Transfer TeamMember links (handle any same-team duplicate cleanly)
  const guestMemberships = await tx.teamMember.findMany({ where: { player_id: guest.player_id } });
  for (const gm of guestMemberships) {
    const dup = await tx.teamMember.findUnique({
      where: { team_id_player_id: { team_id: gm.team_id, player_id: existing.player_id } },
    });
    if (dup) {
      await tx.teamMember.delete({
        where: { team_id_player_id: { team_id: gm.team_id, player_id: guest.player_id } },
      });
    } else {
      await tx.teamMember.update({
        where: { team_id_player_id: { team_id: gm.team_id, player_id: guest.player_id } },
        data: { player_id: existing.player_id },
      });
    }
  }

  await tx.match.updateMany({
    where: { potm_player_id: guest.player_id },
    data: { potm_player_id: existing.player_id },
  });

  await Promise.all([
    tx.ball.updateMany({ where: { striker_id: guest.player_id }, data: { striker_id: existing.player_id } }),
    tx.ball.updateMany({ where: { non_striker_id: guest.player_id }, data: { non_striker_id: existing.player_id } }),
    tx.ball.updateMany({ where: { bowler_id: guest.player_id }, data: { bowler_id: existing.player_id } }),
    tx.ball.updateMany({ where: { fielder_id: guest.player_id }, data: { fielder_id: existing.player_id } }),
    tx.ball.updateMany({
      where: { dismissed_player_id: guest.player_id },
      data: { dismissed_player_id: existing.player_id },
    }),
    tx.playerMatchStat.updateMany({
      where: { player_id: guest.player_id },
      data: { player_id: existing.player_id },
    }),
  ]);

  if (guest.player_stat) {
    const gs = guest.player_stat;
    const mergedHighest = Math.max(existing.player_stat?.highest_score ?? 0, gs.highest_score);
    await tx.playerStat.upsert({
      where: { player_id: existing.player_id },
      create: {
        player_id: existing.player_id,
        matches: gs.matches,
        innings: gs.innings,
        runs: gs.runs,
        balls_faced: gs.balls_faced,
        fours: gs.fours,
        sixes: gs.sixes,
        highest_score: gs.highest_score,
        wickets: gs.wickets,
        balls_bowled: gs.balls_bowled,
        runs_conceded: gs.runs_conceded,
        maidens: gs.maidens,
        catches: gs.catches,
        stumpings: gs.stumpings,
        run_outs: gs.run_outs,
      },
      update: {
        matches: { increment: gs.matches },
        innings: { increment: gs.innings },
        runs: { increment: gs.runs },
        balls_faced: { increment: gs.balls_faced },
        fours: { increment: gs.fours },
        sixes: { increment: gs.sixes },
        highest_score: mergedHighest,
        wickets: { increment: gs.wickets },
        balls_bowled: { increment: gs.balls_bowled },
        runs_conceded: { increment: gs.runs_conceded },
        maidens: { increment: gs.maidens },
        catches: { increment: gs.catches },
        stumpings: { increment: gs.stumpings },
        run_outs: { increment: gs.run_outs },
      },
    });
  }

  await tx.playerStat.deleteMany({ where: { player_id: guest.player_id } });
  await tx.player_profile.delete({ where: { player_id: guest.player_id } });

  const updatedExisting = await tx.player_profile.findUnique({
    where: { player_id: existing.player_id },
    include: { player_stat: true },
  });

  return { mode: "merged" as const, player: updatedExisting };
};

export const createPlayerProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;

    const existing = await prisma.player_profile.findUnique({ where: { user_id: userId } });
    if (existing) {
      return res.status(409).json({ message: "Player profile already exists." });
    }

    const user = await prisma.user.findUnique({ where: { user_id: userId } });
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    const player = await prisma.player_profile.create({
      data: {
        user_id: userId,
        player_name: req.body.player_name ?? user.name,
        player_role: req.body.player_role,
        specialization: req.body.specialization,
        batting_style: req.body.batting_style,
        bowling_style: req.body.bowling_style,
        player_stat: {
          create: {},
        },
      },
      include: { player_stat: true },
    });

    return res.status(201).json({ message: "Player profile created.", player });
  } catch (error) {
    console.error("createPlayerProfile error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const claimGuestProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const result = await prisma.$transaction((tx) => claimGuestProfileInTx(tx, userId, req.body));
    const enriched = await formatPlayerWithMeta(result.player);

    return res.status(200).json({
      message:
        result.mode === "claimed"
          ? "Guest profile and career stats claimed successfully!"
          : "Guest stats merged into your registered profile!",
      mode: result.mode,
      player: enriched,
    });
  } catch (error: any) {
    console.error("claimGuestProfile error:", error);
    const status = error.status ?? 500;
    return res.status(status).json({
      message: status !== 500 ? error.message : "Internal server error.",
    });
  }
};

export const getOwnPlayerProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const player = await prisma.player_profile.findUnique({
      where: { user_id: userId },
      include: { player_stat: true, user: { select: { bio: true } } },
    });
    if (!player) {
      return res.status(404).json({ message: "Player profile not found." });
    }
    const enriched = await formatPlayerWithMeta(player);
    return res.status(200).json({ player: enriched });
  } catch (error) {
    console.error("getOwnPlayerProfile error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const getPlayerById = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const player = await prisma.player_profile.findUnique({
      where: { player_id: id },
      include: { player_stat: true, user: { select: { bio: true } } },
    });
    if (!player) {
      return res.status(404).json({ message: "Player not found." });
    }
    const enriched = await formatPlayerWithMeta(player);
    return res.status(200).json({ player: enriched });
  } catch (error) {
    console.error("getPlayerById error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const updateOwnPlayerProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;
    const existing = await prisma.player_profile.findUnique({ where: { user_id: userId } });
    if (!existing) {
      return res.status(404).json({ message: "Player profile not found." });
    }

    if (req.body.player_name) {
      await prisma.user.update({
        where: { user_id: userId },
        data: { name: req.body.player_name },
      });
    }

    const updated = await prisma.player_profile.update({
      where: { user_id: userId },
      data: req.body,
      include: { player_stat: true, user: { select: { bio: true } } },
    });
    const enriched = await formatPlayerWithMeta(updated);
    return res.status(200).json({ player: enriched });
  } catch (error) {
    console.error("updateOwnPlayerProfile error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const searchPlayers = async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const type = typeof req.query.type === "string" ? req.query.type.toLowerCase() : "registered";
    const role = typeof req.query.role === "string" ? req.query.role.toUpperCase() : "";
    const rawLimit = typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 200;
    const take = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : 200;

    const where: any = {};
    if (type === "registered") {
      where.user_id = { not: null };
    } else if (type === "guest") {
      where.user_id = null;
    }

    if (VALID_ROLES.has(role)) {
      where.player_role = role;
    }

    if (q) {
      where.player_name = {
        contains: q,
        mode: "insensitive",
      };
    }

    const players = await prisma.player_profile.findMany({
      where,
      take,
      orderBy: { player_name: "asc" },
      select: {
        player_id: true,
        user_id: true,
        player_name: true,
        player_role: true,
        batting_style: true,
        bowling_style: true,
        specialization: true,
        rating: true,
        player_stat: true,
      },
    });

    return res.status(200).json({
      players: players.map((p) => ({
        ...p,
        is_guest: p.user_id === null,
      })),
    });
  } catch (error) {
    console.error("searchPlayers error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const getLeaderboard = async (req: Request, res: Response) => {
  try {
    const rawLimit = typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 10;
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 10;
    const includeGuests = req.query.include_guests !== "false";

    const rows = await prisma.playerStat.findMany({
      where: includeGuests ? {} : { player: { user_id: { not: null } } },
      include: {
        player: {
          select: {
            player_id: true,
            user_id: true,
            player_name: true,
          },
        },
      },
    });

    const batting = rows
      .filter((r) => r.innings > 0 || r.runs > 0 || r.balls_faced > 0)
      .map((r) => ({
        player_id: r.player.player_id,
        player_name: r.player.player_name,
        is_guest: r.player.user_id === null,
        matches: r.matches,
        runs: r.runs,
        average: r.innings > 0 ? +(r.runs / r.innings).toFixed(2) : 0,
        strike_rate: r.balls_faced > 0 ? +((r.runs / r.balls_faced) * 100).toFixed(2) : 0,
      }))
      .sort((a, b) => {
        if (b.runs !== a.runs) return b.runs - a.runs;
        if (b.average !== a.average) return b.average - a.average;
        if (b.strike_rate !== a.strike_rate) return b.strike_rate - a.strike_rate;
        if (a.matches !== b.matches) return a.matches - b.matches;
        return a.player_name.localeCompare(b.player_name);
      })
      .slice(0, limit);

    const bowling = rows
      .filter((r) => r.balls_bowled > 0 || r.wickets > 0)
      .map((r) => ({
        player_id: r.player.player_id,
        player_name: r.player.player_name,
        is_guest: r.player.user_id === null,
        matches: r.matches,
        wickets: r.wickets,
        economy: r.balls_bowled > 0 ? +(r.runs_conceded / (r.balls_bowled / 6)).toFixed(2) : 0,
      }))
      .sort((a, b) => {
        if (b.wickets !== a.wickets) return b.wickets - a.wickets;
        if (a.economy !== b.economy) return a.economy - b.economy;
        if (a.matches !== b.matches) return a.matches - b.matches;
        return a.player_name.localeCompare(b.player_name);
      })
      .slice(0, limit);

    return res.status(200).json({ batting, bowling });
  } catch (error) {
    console.error("getLeaderboard error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const adminUpdatePlayer = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await prisma.player_profile.findUnique({ where: { player_id: id } });
    if (!existing) {
      return res.status(404).json({ message: "Player not found." });
    }

    if (req.body.player_name && existing.user_id) {
      await prisma.user.update({
        where: { user_id: existing.user_id },
        data: { name: req.body.player_name },
      });
    }

    const updated = await prisma.player_profile.update({
      where: { player_id: id },
      data: req.body,
      include: { player_stat: true, user: { select: { bio: true } } },
    });
    const enriched = await formatPlayerWithMeta(updated);
    return res.status(200).json({ message: "Player updated.", player: enriched });
  } catch (error) {
    console.error("adminUpdatePlayer error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const adminDeletePlayer = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await prisma.player_profile.findUnique({ where: { player_id: id } });
    if (!existing) {
      return res.status(404).json({ message: "Player not found." });
    }

    const [ballCount, matchStatCount] = await Promise.all([
      prisma.ball.count({
        where: {
          OR: [
            { striker_id: id },
            { non_striker_id: id },
            { bowler_id: id },
            { fielder_id: id },
            { dismissed_player_id: id },
          ],
        },
      }),
      prisma.playerMatchStat.count({ where: { player_id: id } }),
    ]);

    if (ballCount > 0 || matchStatCount > 0) {
      return res.status(409).json({
        message: "This player appears in existing match ball or scorecard records. Delete those matches first.",
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.match.updateMany({ where: { potm_player_id: id }, data: { potm_player_id: null } });
      await tx.teamMember.deleteMany({ where: { player_id: id } });
      await tx.playerStat.deleteMany({ where: { player_id: id } });
      await tx.player_profile.delete({ where: { player_id: id } });
    });

    return res.status(200).json({ message: "Player deleted successfully." });
  } catch (error) {
    console.error("adminDeletePlayer error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};
