import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Pool } from "pg";

export const PG_POOL = "NGELP_PG_POOL";

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Pool => {
        const connectionString = config.get<string>("DATABASE_URL");
        if (!connectionString) {
          throw new Error("DATABASE_URL is required. Copy api/.env.example to api/.env.");
        }
        return new Pool({
          connectionString,
          ssl: connectionString.includes("sslmode=require")
            ? { rejectUnauthorized: false }
            : undefined,
          max: 5,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 10_000,
        });
      },
    },
  ],
  exports: [PG_POOL],
})
export class DatabaseModule {}
