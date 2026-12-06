import { Router } from "express";
import { authMiddleware, requireAdmin } from "../middleware/auth.middleware";
import { validate } from "../middleware/validate.middleware";
import {
  claimGuestSchema,
  createPlayerProfileSchema,
  updatePlayerProfileSchema,
} from "../validators/player.validator";
import {
  adminDeletePlayer,
  adminUpdatePlayer,
  claimGuestProfile,
  createPlayerProfile,
  getLeaderboard,
  getOwnPlayerProfile,
  getPlayerById,
  searchPlayers,
  updateOwnPlayerProfile,
} from "../controllers/player.controller";

const router = Router();

router.get("/", searchPlayers);
router.get("/leaderboard", getLeaderboard);
router.post("/profile", authMiddleware, validate(createPlayerProfileSchema), createPlayerProfile);
router.get("/profile", authMiddleware, getOwnPlayerProfile);
router.patch("/profile", authMiddleware, validate(updatePlayerProfileSchema), updateOwnPlayerProfile);
router.post("/claim-guest", authMiddleware, validate(claimGuestSchema), claimGuestProfile);
router.get("/:id", getPlayerById);
router.patch("/:id", authMiddleware, requireAdmin, validate(updatePlayerProfileSchema), adminUpdatePlayer);
router.delete("/:id", authMiddleware, requireAdmin, adminDeletePlayer);

export default router;