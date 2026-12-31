import { Pool } from "pg";
import { readFile, readdir } from "node:fs/promises";

export async function connect(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });
  pool.on("error", (error) =>
    console.error("Idle PostgreSQL connection failed", error.message),
  );
  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // All pods share the migration lock until commit or rollback.
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('dayleaf.migrations'))",
      );
      await client.query(
        "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
      );
      const dir = new URL("../migrations/", import.meta.url);
      for (const file of (await readdir(dir))
        .filter((name) => name.endsWith(".sql"))
        .sort()) {
        const result = await client.query(
          "INSERT INTO schema_migrations(name) VALUES ($1) ON CONFLICT DO NOTHING",
          [file],
        );
        if (result.rowCount)
          await client.query(await readFile(new URL(file, dir), "utf8"));
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return pool;
  } catch (error) {
    await pool.end();
    throw error;
  }
}
