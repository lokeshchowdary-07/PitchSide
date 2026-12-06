import { Request, Response } from "express";
import prisma from "../prisma";

export const createTeam = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;

    const player = await prisma.player_profile.findUnique({ where: { user_id: userId } });
    if (!player) {
      return res.status(400).json({ message: "Create a player profile before creating a team." });
    }

    const team = await prisma.team.create({
      data: {
        team_name: req.body.team_name,
        logo: req.body.logo,
        description: req.body.description,
        team_members: {
          create: {
            player_id: player.player_id,
            role_team: "CAPTAIN",
            status: "ACTIVE",
            joined_at: new Date(),
          },
        },
        team_stat: {
          create: {},
        },
      },
      include: { team_members: true, team_stat: true },
    });

    return res.status(201).json({ message: "Team created.", team });
  } catch (error) {
    console.error("createTeam error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const getTeamById = async (req: Request, res: Response) => {
  try {
    const { teamId } = req.params as { teamId: string };
    const team = await prisma.team.findFirst({
      where: { team_id: teamId, is_archived: false },
      include: {
        team_members: {
          where: { status: "ACTIVE" },
          include: { player_profile: true },
        },
        team_stat: true,
      },
    });
    if (!team) {
      return res.status(404).json({ message: "Team not found." });
    }
    return res.status(200).json({ team });
  } catch (error) {
    console.error("getTeamById error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const updateTeam = async (req: Request, res: Response) => {
  try {
    const teamId = req.params.teamId as string;

    const team = await prisma.team.findFirst({ where: { team_id: teamId, is_archived: false } });
    if (!team) {
      return res.status(404).json({ message: "Team not found." });
    }

    const updated = await prisma.team.update({
      where: { team_id: teamId },
      data: req.body,
    });

    return res.status(200).json({ message: "Team updated.", team: updated });
  } catch (error) {
    console.error("updateTeam error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const deleteTeam = async (req: Request, res: Response) => {
  try {
    const teamId = req.params.teamId as string;

    const team = await prisma.team.findFirst({ where: { team_id: teamId, is_archived: false } });
    if (!team) {
      return res.status(404).json({ message: "Team not found." });
    }

    // Soft delete: marks team as archived preserving historical matches and player records
    await prisma.team.update({
      where: { team_id: teamId },
      data: { is_archived: true },
    });

    return res.status(200).json({ message: "Team deleted successfully (archived)." });
  } catch (error) {
    console.error("deleteTeam error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const listMyTeams = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;

    const player = await prisma.player_profile.findUnique({ where: { user_id: userId } });
    if (!player) {
      return res.status(200).json({ teams: [] });
    }

    const memberships = await prisma.teamMember.findMany({
      where: {
        player_id: player.player_id,
        status: "ACTIVE",
        team: { is_archived: false, is_temporary: false },
      },
      include: { team: true },
    });

    return res.status(200).json({ teams: memberships.map((m) => m.team) });
  } catch (error) {
    console.error("listMyTeams error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};

export const listAllTeams = async (req: Request, res: Response) => {
  try {
    const teams = await prisma.team.findMany({
      where: { is_archived: false, is_temporary: false },
      orderBy: { created_at: "desc" },
      include: {
        team_stat: true,
        team_members: { where: { status: "ACTIVE" }, select: { player_id: true } },
      },
    });
    return res.status(200).json({ teams });
  } catch (error) {
    console.error("listAllTeams error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};
