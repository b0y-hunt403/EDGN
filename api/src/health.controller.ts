import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import { Pool } from "pg";
import { PG_POOL } from "./database";

@Controller()
export class HealthController {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  @Get("health")
  async health() {
    const start = Date.now();
    try {
      await this.pool.query("SELECT 1");
      const migrations = await this.pool
        .query<{ count: number }>(
          `SELECT count(*)::int AS count FROM schema_migrations`,
        )
        .catch(() => ({ rows: [{ count: 0 }] }));
      return {
        status: "ok",
        service: "ngelp-api",
        version: "2.0.0",
        database: "connected",
        latencyMs: Date.now() - start,
        migrationsApplied: migrations.rows[0]?.count ?? 0,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        title: "Database unavailable",
        detail:
          error instanceof Error
            ? `Database health check failed: ${error.message}`
            : "Database health check failed.",
      });
    }
  }
}
