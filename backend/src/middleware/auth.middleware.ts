import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { JWT_SECRET, isAdminEmail } from "../config/env";
import prisma from "../prisma";

export const isUserAdmin = async (userId?: string): Promise<boolean> => {
  if (!userId) return false;
  const user = await prisma.user.findUnique({
    where: { user_id: userId },
    select: { email: true },
  });
  return isAdminEmail(user?.email);
};

export const authMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Authorization token missing.",
    });
  }
  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    (req as any).user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token.",
    });
  }
};

export const requireAdmin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized token." });
    }
    const admin = await isUserAdmin(userId);
    if (!admin) {
      return res.status(403).json({ message: "Admin access required." });
    }
    (req as any).isAdmin = true;
    return next();
  } catch (error) {
    console.error("requireAdmin error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};
