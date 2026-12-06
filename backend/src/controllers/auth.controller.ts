import { Request, Response } from "express";
import bcrypt from "bcrypt";
import prisma from "../prisma";
import { generateToken } from "../utils/jwt.utils";
import { claimGuestProfileInTx } from "./player.controller";
import { isAdminEmail } from "../config/env";

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({
        message: "Invalid credentials.",
      });
    }

    const isPasswordCorrect = await bcrypt.compare(password, user.password);
    if (!isPasswordCorrect) {
      return res.status(401).json({
        message: "Invalid credentials.",
      });
    }

    const token = generateToken(user.user_id);

    return res.status(200).json({
      message: "Login successful.",
      token,
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        profile_picture: user.profile_picture,
        bio: user.bio,
        is_admin: isAdminEmail(user.email),
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({
      message: "Internal server error.",
    });
  }
};

export const register = async (req: Request, res: Response) => {
  try {
    const { name, email, password, claim_guest_player_id } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email and password are required.",
      });
    }

    const emailExists = await prisma.user.findUnique({
      where: { email },
    });

    if (emailExists) {
      return res.status(409).json({
        message: "Email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const { user, player } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          name,
          email,
          password: hashedPassword,
        },
      });

      let claimedPlayer = null;
      if (claim_guest_player_id) {
        const claimed = await claimGuestProfileInTx(tx, createdUser.user_id, {
          guest_player_id: claim_guest_player_id,
          player_name: name,
        });
        claimedPlayer = claimed.player;
      }

      return { user: createdUser, player: claimedPlayer };
    });

    const token = generateToken(user.user_id);

    return res.status(201).json({
      message: player
        ? "User registered and guest player stats claimed!"
        : "User registration is successful.",
      token,
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        profile_picture: user.profile_picture,
        bio: user.bio,
        is_admin: isAdminEmail(user.email),
      },
      ...(player ? { player } : {}),
    });
  } catch (error: any) {
    console.error("Registration error:", error);
    const status = error.status ?? 500;
    return res.status(status).json({
      message: status !== 500 ? error.message : "Internal server error.",
    });
  }
};

export const me = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.userId;

    const user = await prisma.user.findUnique({
      where: { user_id: userId },
    });

    if (!user) {
      return res.status(404).json({
        message: "User not found.",
      });
    }

    return res.status(200).json({
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        profile_picture: user.profile_picture,
        bio: user.bio,
        is_admin: isAdminEmail(user.email),
      },
    });
  } catch (error) {
    console.error("Me error:", error);
    return res.status(500).json({
      message: "Internal server error.",
    });
  }
};
