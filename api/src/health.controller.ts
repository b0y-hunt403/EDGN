import { Controller, Get, Inject } from "@nestjs/common";
import { Pool } from "pg";
import { PG_POOL } from "./database";

@Controller()
export class HealthController {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  @Get("health")
  async health() {
    await this.pool.query("SELECT 1");
    return {
      status: "ok",
      service: "ngelp-api",
      database: "connected",
      timestamp: new Date().toISOString(),
    };
  }
}
