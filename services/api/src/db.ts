import { Pool, type PoolClient, type PoolConfig, type QueryResult } from "pg";

// Minimal pool surface the repositories use, so a failover wrapper can
// stand in for a plain pg Pool.
export interface DbPool {
  query(text: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<PoolClient>;
}

export type DatabaseRole = "primary" | "fallback";

// Hosted Postgres requires TLS; local docker Postgres does not offer
// it. Remote hosts always get TLS with strict certificate
// verification, whether or not the connection string asks for it;
// pooled connection strings should still carry sslmode=verify-full so
// the intent is explicit (see docs/deploy-v2-vercel.md). Plain
// connections stay only for localhost development and an explicit
// sslmode=disable.
export function sslConfig(databaseUrl: string): PoolConfig["ssl"] {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return undefined;
  }
  const sslmode = url.searchParams.get("sslmode");
  if (sslmode === "disable") return undefined;
  if (sslmode === "verify-full" || sslmode === "verify-ca") {
    return { rejectUnauthorized: true };
  }
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (local) return undefined;
  return { rejectUnauthorized: true };
}

function makePool(databaseUrl: string): Pool {
  return new Pool({
    connectionString: databaseUrl,
    // Serverless-safe: each warm instance holds at most a few
    // connections, so many concurrent instances cannot exhaust the
    // hosted database's connection limit. Prefer the provider's
    // pooled connection string.
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: sslConfig(databaseUrl)
  });
}

// Failures while opening a connection: the query never reached the
// server, so retrying it on the fallback database is safe.
const CONNECT_FAILURE_CODES = new Set([
  "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT",
  "08000", "08001", "08004", "57P03", "53300"
]);
// Failures mid-connection: the query may or may not have applied, so
// it is never retried automatically; only later queries switch over.
const CONNECTION_LOST_CODES = new Set([
  "ECONNRESET", "EPIPE", "08003", "08006", "08007", "57P01", "57P02"
]);

function errorCode(err: unknown): string {
  return (err as { code?: string })?.code ?? "";
}

export function isConnectFailure(err: unknown): boolean {
  if (CONNECT_FAILURE_CODES.has(errorCode(err))) return true;
  const message = err instanceof Error ? err.message : "";
  return /timeout expired|connection timeout/i.test(message);
}

export function isConnectionLost(err: unknown): boolean {
  if (CONNECTION_LOST_CODES.has(errorCode(err))) return true;
  const message = err instanceof Error ? err.message : "";
  return /connection terminated|terminating connection|server closed the connection/i.test(message);
}

// Availability failover, not replication: if the primary Postgres is
// unreachable, queries switch to the fallback Postgres and stay there
// for the life of this instance. There is no automatic failback;
// returning to the primary is a manual decision after the two
// databases are reconciled (see docs/deploy-v2-vercel.md). Query
// errors (bad SQL, constraint violations) never trigger a switch.
export class FailoverPool implements DbPool {
  private active: DatabaseRole = "primary";

  constructor(
    private primary: DbPool,
    private fallback?: DbPool,
    private log: (line: string) => void = (line) => console.error(line)
  ) {}

  get activeRole(): DatabaseRole {
    return this.active;
  }

  private pool(): DbPool {
    return this.active === "fallback" && this.fallback ? this.fallback : this.primary;
  }

  // Switches to the fallback if not already there, logging only the
  // transition. Returns whether a fallback exists to retry on, so
  // every caller that failed against the primary can retry even when
  // a concurrent caller performed the switch first.
  private switchToFallback(reason: unknown): boolean {
    if (!this.fallback) return false;
    if (this.active !== "fallback") {
      this.active = "fallback";
      this.log(JSON.stringify({
        level: "error",
        msg: "primary database unreachable, switching to fallback database",
        code: errorCode(reason) || undefined
      }));
    }
    return true;
  }

  async query(text: string, params?: unknown[]): Promise<QueryResult> {
    const roleAtStart = this.active;
    try {
      return await this.pool().query(text, params);
    } catch (err) {
      // Retry once on the fallback only when this query failed to
      // connect to the primary; a failure already on the fallback, a
      // query error, or a mid-query connection loss never retries.
      if (roleAtStart === "primary" && isConnectFailure(err) && this.switchToFallback(err)) {
        return this.fallback!.query(text, params);
      }
      if (isConnectionLost(err)) this.switchToFallback(err);
      throw err;
    }
  }

  async connect(): Promise<PoolClient> {
    const roleAtStart = this.active;
    try {
      return await this.pool().connect();
    } catch (err) {
      if (
        roleAtStart === "primary" &&
        (isConnectFailure(err) || isConnectionLost(err)) &&
        this.switchToFallback(err)
      ) {
        return this.fallback!.connect();
      }
      throw err;
    }
  }

  async end(): Promise<void> {
    const pools = [this.primary, this.fallback].filter(
      (p): p is Pool => p instanceof Pool
    );
    await Promise.all(pools.map((p) => p.end()));
  }
}

let pool: FailoverPool | undefined;

export function getPool(databaseUrl: string, fallbackUrl?: string): FailoverPool {
  if (!pool) {
    pool = new FailoverPool(
      makePool(databaseUrl),
      fallbackUrl ? makePool(fallbackUrl) : undefined
    );
  }
  return pool;
}

export type DatabaseStatus = DatabaseRole | "not_configured" | "unavailable";

export async function checkDatabase(
  databaseUrl?: string,
  fallbackUrl?: string
): Promise<DatabaseStatus> {
  if (!databaseUrl) return "not_configured";
  const failover = getPool(databaseUrl, fallbackUrl);
  try {
    await failover.query("SELECT 1");
    return failover.activeRole;
  } catch {
    return "unavailable";
  }
}

export async function closePool(): Promise<void> {
  if (pool) { await pool.end(); pool = undefined; }
}
