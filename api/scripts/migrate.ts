import "dotenv/config";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { buildPgSslOption, normalizePgConnectionString } from "../src/database";

export async function runMigrations(pool: Pool): Promise<string[]> {
  const migrationsDir = join(__dirname, "..", "sql", "migrations");
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version     VARCHAR(80) PRIMARY KEY,
      name        VARCHAR(200) NOT NULL,
      checksum    VARCHAR(64) NOT NULL,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const applied: string[] = [];
  for (const file of files) {
    const version = file.split("_")[0];
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");

    const existing = await pool.query<{ checksum: string }>(
      "SELECT checksum FROM schema_migrations WHERE version = $1 LIMIT 1",
      [version],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].checksum === checksum) {
        continue;
      }
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query(
        `INSERT INTO schema_migrations (version, name, checksum)
         VALUES ($1, $2, $3)
         ON CONFLICT (version) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = now()`,
        [version, file, checksum],
      );
      await client.query("COMMIT");
      applied.push(file);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  return applied;
}

if (require.main === module) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL is required in api/.env");
    process.exit(1);
  }
  const pool = new Pool({
    connectionString: normalizePgConnectionString(connectionString),
    ssl: buildPgSslOption(connectionString),
    connectionTimeoutMillis: 30_000,
  });
  runMigrations(pool)
    .then(async (applied) => {
      console.log(
        applied.length
          ? `Applied migrations: ${applied.join(", ")}`
          : "All migrations are already up to date.",
      );
      await pool.end();
    })
    .catch(async (error) => {
      console.error("Migration failed:", error);
      await pool.end();
      process.exit(1);
    });
}
