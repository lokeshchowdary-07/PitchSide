import "dotenv/config";

const stripWrappingQuotes = (value: string): string => value.trim().replace(/^["']+|["']+$/g, "");

export const IS_PRODUCTION = stripWrappingQuotes(process.env.NODE_ENV || "").toLowerCase() === "production";
export const PORT = Number(process.env.PORT) || 3000;

const devFallbackJwtSecret = "PitchSide_JWT_Secret_2026_Development";
const envJwtSecret = stripWrappingQuotes(process.env.JWT_SECRET || "");
if (IS_PRODUCTION && !envJwtSecret) {
  throw new Error("JWT_SECRET environment variable must be set in production.");
}

export const JWT_SECRET = envJwtSecret || devFallbackJwtSecret;

const normalizeOrigin = (value: string): string => stripWrappingQuotes(value).replace(/\/+$/, "");

export const configuredCorsOrigins = stripWrappingQuotes(process.env.CORS_ORIGIN || "")
  .split(",")
  .map(normalizeOrigin)
  .filter(Boolean);

const allowVercelPreviews =
  stripWrappingQuotes(process.env.CORS_ALLOW_VERCEL_PREVIEWS || "").toLowerCase() === "true";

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
const DEFAULT_ADMIN_EMAIL = "pangulurilokesh7@gmail.com";

export const ADMIN_EMAILS = new Set([
  DEFAULT_ADMIN_EMAIL,
  ...stripWrappingQuotes(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => stripWrappingQuotes(e).toLowerCase())
    .filter(Boolean),
]);

export const isAdminEmail = (email?: string | null): boolean =>
  Boolean(email && ADMIN_EMAILS.has(email.trim().toLowerCase()));

export const corsOriginHandler = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
) => {
  callback(null, isAllowedOrigin(origin));
};
