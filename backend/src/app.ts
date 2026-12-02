import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import authRoutes from "./routes/auth.routes";
import playerRoutes from "./routes/player.routes";
import teamRoutes from "./routes/team.routes";
import matchRoutes from "./routes/match.routes";
import { initSocket } from "./socket";
import { errorHandler } from "./middleware/errorHandler.middleware";
import { PORT, IS_PRODUCTION, configuredCorsOrigins, corsOriginHandler } from "./config/env";

const app = express();
app.set("trust proxy", 1);

const httpServer = createServer(app);
initSocket(httpServer);

if (IS_PRODUCTION && configuredCorsOrigins.length === 0) {
  console.warn(
    "WARNING: CORS_ORIGIN is not set in production. Cross-origin browser requests will be blocked until CORS_ORIGIN is configured."
  );
}

app.use(
  cors({
    origin: corsOriginHandler,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/auth", authRoutes);
app.use("/players", playerRoutes);
app.use("/teams", teamRoutes);
app.use("/matches", matchRoutes);

app.use(errorHandler); // must be registered last — after every route

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Pitchside API listening on 0.0.0.0:${PORT}`);
});
