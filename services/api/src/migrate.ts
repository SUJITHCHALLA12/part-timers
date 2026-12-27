import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";
import { loadConfig } from "./config";

export async function runMigrations(databaseUrl: string): Promise<string[]> {
  const pool = new Pool({ connectionString: databaseUrl });
  const applied: string[] = [];
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    // Works from src/ (tsx) and dist/src/ (compiled).
    const candidates = [path.join(__dirname, "..", "migrations"), path.join(__dirname, "..", "..", "migrations")];
    let dir = candidates[0];
    for (const candidate of candidates) {
      try { await access(candidate); dir = candidate; break; } catch { /* try next */ }
    }
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      const existing = await pool.query("SELECT 1 FROM schema_migrations WHERE name = $1", [file]);
      if (existing.rowCount) continue;
      const sql = await readFile(path.join(dir, file), "utf8");
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        applied.push(file);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally { client.release(); }
    }
    return applied;
  } finally { await pool.end(); }
}

if (require.main === module) {
  const config = loadConfig();
  if (!config.databaseUrl) throw new Error("DATABASE_URL is required to run migrations");
  runMigrations(config.databaseUrl)
    .then((applied) => console.log(JSON.stringify({ level: "info", msg: "migrations applied", applied })))
    .catch((err: unknown) => { console.error(err); process.exit(1); });
}
