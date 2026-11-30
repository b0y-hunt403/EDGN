import { resolve } from "node:path";

export interface ValidatedEnv {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  corsOrigins: string[];
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  uploadDir: string;
  maxUploadBytes: number;
  appBaseUrl: string;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpUser: string | null;
  smtpPass: string | null;
  smtpFrom: string;
}

const REDACTED_KEYS = new Set(["DATABASE_URL", "JWT_SECRET", "SMTP_PASS"]);

export function validateEnv(raw: NodeJS.ProcessEnv = process.env): ValidatedEnv {
  const errors: string[] = [];

  const nodeEnvRaw = (raw.NODE_ENV ?? "development").trim();
  const nodeEnv =
    nodeEnvRaw === "production" || nodeEnvRaw === "test"
      ? nodeEnvRaw
      : "development";

  const port = Number(raw.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push("PORT must be a valid TCP port between 1 and 65535.");
  }

  const databaseUrl = (raw.DATABASE_URL ?? "").trim();
  if (!databaseUrl) {
    errors.push(
      "DATABASE_URL is required (e.g. Neon PostgreSQL connection string with ?sslmode=require).",
    );
  } else if (
    !databaseUrl.startsWith("postgres://") &&
    !databaseUrl.startsWith("postgresql://")
  ) {
    errors.push("DATABASE_URL must be a valid postgresql:// or postgres:// URI.");
  }

  const jwtSecret = (raw.JWT_SECRET ?? "").trim();
  if (!jwtSecret || jwtSecret.length < 32) {
    errors.push("JWT_SECRET must be at least 32 characters.");
  }

  const corsOrigins = (raw.CORS_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (corsOrigins.length === 0) {
    errors.push("CORS_ORIGIN must include at least one allowed origin.");
  }

  const accessTokenTtlSeconds = Number(raw.ACCESS_TOKEN_TTL_SECONDS ?? 900);
  if (!Number.isFinite(accessTokenTtlSeconds) || accessTokenTtlSeconds < 60) {
    errors.push("ACCESS_TOKEN_TTL_SECONDS must be >= 60.");
  }

  const refreshTokenTtlDays = Number(raw.REFRESH_TOKEN_TTL_DAYS ?? 7);
  if (!Number.isFinite(refreshTokenTtlDays) || refreshTokenTtlDays < 1) {
    errors.push("REFRESH_TOKEN_TTL_DAYS must be >= 1.");
  }

  const maxUploadBytes = Number(raw.MAX_UPLOAD_BYTES ?? 10 * 1024 * 1024);
  if (!Number.isFinite(maxUploadBytes) || maxUploadBytes < 1024) {
    errors.push("MAX_UPLOAD_BYTES must be >= 1024.");
  }

  if (errors.length > 0) {
    const safePresent = Object.keys(raw)
      .filter((k) => !REDACTED_KEYS.has(k) && ["PORT", "NODE_ENV", "CORS_ORIGIN"].includes(k))
      .join(", ");
    throw new Error(
      `NGELP API startup environment validation failed (present: ${safePresent || "none"}):\n - ${errors.join("\n - ")}`,
    );
  }

  return {
    nodeEnv,
    port,
    databaseUrl,
    jwtSecret,
    corsOrigins,
    accessTokenTtlSeconds,
    refreshTokenTtlDays,
    uploadDir: resolve(process.cwd(), raw.UPLOAD_DIR ?? "storage/documents"),
    maxUploadBytes,
    appBaseUrl: (raw.APP_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
    smtpHost: raw.SMTP_HOST?.trim() || null,
    smtpPort: raw.SMTP_PORT ? Number(raw.SMTP_PORT) : null,
    smtpUser: raw.SMTP_USER?.trim() || null,
    smtpPass: raw.SMTP_PASS?.trim() || null,
    smtpFrom: raw.SMTP_FROM?.trim() || "no-reply@ngelp.local",
  };
}
