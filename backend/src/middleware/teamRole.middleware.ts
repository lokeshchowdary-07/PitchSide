import { Request, Response, NextFunction } from "express";
import { TeamRole } from "@prisma/client";
import prisma from "../prisma";
import { isUserAdmin } from "./auth.middleware";

export const requireTeamRole = (allowedRoles: TeamRole[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).user?.userId;
      if (!userId) {
        return res.status(401).json({ message: "Unauthorized token." });
      }

      const { teamId } = req.params as { teamId: string };
      if (!teamId) {
        return res.status(400).json({ message: "Team ID is required." });
      }

      if (await isUserAdmin(userId)) {
        (req as any).isAdmin = true;
        return next();
      }

      const player = await prisma.player_profile.findUnique({ where: { user_id: userId } });
      if (!player) {
        return res.status(403).json({ message: "You need a player profile to do this." });
      }

      const membership = await prisma.teamMember.findUnique({
        where: { team_id_player_id: { team_id: teamId, player_id: player.player_id } },
      });

      if (!membership || membership.status !== "ACTIVE" || !allowedRoles.includes(membership.role_team)) {
        return res.status(403).json({ message: "You don't have permission to do this." });
      }

      (req as any).membership = membership;
      (req as any).player = player;
      next();
    } catch (error) {
      console.error("requireTeamRole error:", error);
      return res.status(500).json({ message: "Internal server error." });
    }
  };
