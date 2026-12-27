import { Pool } from "pg";

let pool: Pool | undefined;

export function getPool(databaseUrl: string): Pool {
  if (!pool) pool = new Pool({ connectionString: databaseUrl });
  return pool;
}

export async function checkDatabase(databaseUrl?: string): Promise<"ok" | "not_configured" | "unavailable"> {
  if (!databaseUrl) return "not_configured";
  try {
    await getPool(databaseUrl).query("SELECT 1");
    return "ok";
  } catch {
    return "unavailable";
  }
}

export async function closePool(): Promise<void> {
  if (pool) { await pool.end(); pool = undefined; }
}
