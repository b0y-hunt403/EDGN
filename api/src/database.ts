import { setDefaultResultOrder } from "node:dns";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { Global, Inject, Module, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Pool } from "pg";
import { logStructured } from "./common/request-logger.middleware";

setDefaultResultOrder("ipv4first");
setDefaultAutoSelectFamilyAttemptTimeout(2000);

export const PG_POOL = "NGELP_PG_POOL";

const STARTUP_MAX_ATTEMPTS = 3;
const STARTUP_RETRY_DELAY_MS = 1500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizePgConnectionString(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    if (
      parsed.searchParams.get("sslmode") === "require" &&
      !parsed.searchParams.has("uselibpqcompat")
    ) {
      parsed.searchParams.set("uselibpqcompat", "true");
    }
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

function formatDatabaseError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const aggregate = error as Error & { code?: string; errors?: unknown[] };
  if (aggregate.message) return aggregate.message;
  if (Array.isArray(aggregate.errors) && aggregate.errors.length > 0) {
    return aggregate.errors
      .map((item) => (item instanceof Error ? item.message || (item as Error & { code?: string }).code : String(item)))
      .filter(Boolean)
      .join("; ");
  }
  return aggregate.code || error.name || "Unknown database error";
}

export function buildPgSslOption(connectionString: string) {
  if (
    connectionString.includes("sslmode=require") ||
    connectionString.includes("sslmode=verify-full") ||
    connectionString.includes("neon.tech")
  ) {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Pool => {
        const connectionString = config.get<string>("DATABASE_URL");
        if (!connectionString) {
          throw new Error(
            "DATABASE_URL is required. Copy api/.env.example to api/.env and set your Neon PostgreSQL connection string.",
          );
        }
        const pool = new Pool({
          connectionString: normalizePgConnectionString(connectionString),
          ssl: buildPgSslOption(connectionString),
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 30_000,
        });
        pool.on("error", (err) => {
          logStructured("error", "pg_pool_error", { message: err.message });
        });
        return pool;
      },
    },
  ],
  exports: [PG_POOL],
})
export class DatabaseModule implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleInit(): Promise<void> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= STARTUP_MAX_ATTEMPTS; attempt++) {
      try {
        const start = Date.now();
        const { rows } = await this.pool.query<{ now: string; db: string }>(
          "SELECT now()::text AS now, current_database() AS db",
        );
        logStructured("info", "database_connected", {
          database: rows[0]?.db,
          latencyMs: Date.now() - start,
        });
        return;
      } catch (error) {
        lastError = error;
        const message = formatDatabaseError(error);
        if (attempt < STARTUP_MAX_ATTEMPTS) {
          logStructured("warn", "database_connection_retry", {
            attempt,
            maxAttempts: STARTUP_MAX_ATTEMPTS,
            message,
          });
          await sleep(STARTUP_RETRY_DELAY_MS * attempt);
          continue;
        }
        logStructured("error", "database_connection_failed", { message });
        throw new Error(
          `Failed to connect to Neon PostgreSQL during startup: ${message}`,
        );
      }
    }
    throw lastError;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
