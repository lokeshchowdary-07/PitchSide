import "dotenv/config";

export const IS_PRODUCTION = process.env.NODE_ENV === "production";
export const PORT = Number(process.env.PORT) || 3000;

const devFallbackJwtSecret = "PitchSide_JWT_Secret_2026_Development";
if (IS_PRODUCTION && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable must be set in production.");
}

export const JWT_SECRET = process.env.JWT_SECRET || devFallbackJwtSecret;

const normalizeOrigin = (value: string): string => value.trim().replace(/\/+$/, "");

export const configuredCorsOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map(normalizeOrigin)
  .filter(Boolean);

const allowVercelPreviews = process.env.CORS_ALLOW_VERCEL_PREVIEWS === "true";

/**
 * Validates browser Origin headers against CORS_ORIGIN (and optional Vercel preview domains).
 */
export const isAllowedOrigin = (origin?: string): boolean => {
  if (!origin) return true;

  const normalized = normalizeOrigin(origin);

  if (configuredCorsOrigins.includes("*")) return true;
  if (configuredCorsOrigins.includes(normalized)) return true;

  if (allowVercelPreviews && /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app$/i.test(normalized)) {
    return true;
  }

  if (!IS_PRODUCTION && configuredCorsOrigins.length === 0) {
    return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized);
  }

  return false;
};

/**
 * Shared origin callback compatible with Express cors() and Socket.io CORS config.
 */
export const corsOriginHandler = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) => {
  callback(null, isAllowedOrigin(origin));
};
