import { Pool, type PoolClient, type PoolConfig, type QueryResult } from "pg";

// Minimal pool surface the repositories use, so a failover wrapper can
// stand in for a plain pg Pool.
export interface DbPool {
  query(text: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<PoolClient>;
}

export type DatabaseRole = "primary" | "fallback";

// Hosted Postgres requires TLS; local docker Postgres does not offer
// it. Enable SSL when the connection string asks for it (sslmode) or
// the host is remote, and stay plain for localhost so local
// development keeps working. rejectUnauthorized is off because pooled
// endpoints present certificates that do not verify against the pooler
// hostname; sslmode=verify-full in the URL keeps strict verification.
function sslConfig(databaseUrl: string): PoolConfig["ssl"] {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return undefined;
  }
  const sslmode = url.searchParams.get("sslmode");
  if (sslmode === "disable") return undefined;
  if (sslmode === "verify-full") return { rejectUnauthorized: true };
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (sslmode || !local) return { rejectUnauthorized: false };
  return undefined;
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

  private switchToFallback(reason: unknown): boolean {
    if (!this.fallback || this.active === "fallback") return false;
    this.active = "fallback";
    this.log(JSON.stringify({
      level: "error",
      msg: "primary database unreachable, switching to fallback database",
      code: errorCode(reason) || undefined
    }));
    return true;
  }

  async query(text: string, params?: unknown[]): Promise<QueryResult> {
    try {
      return await this.pool().query(text, params);
    } catch (err) {
      if (isConnectFailure(err) && this.switchToFallback(err)) {
        return this.pool().query(text, params);
      }
      if (isConnectionLost(err)) this.switchToFallback(err);
      throw err;
    }
  }

  async connect(): Promise<PoolClient> {
    try {
      return await this.pool().connect();
    } catch (err) {
      if ((isConnectFailure(err) || isConnectionLost(err)) && this.switchToFallback(err)) {
        return this.pool().connect();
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
