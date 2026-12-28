import { FailoverPool, sslConfig, type DbPool } from "../src/db";
import type { PoolClient, QueryResult } from "pg";

function okPool(rows: unknown[] = [{ ok: 1 }]): DbPool & { calls: number } {
  const pool = {
    calls: 0,
    async query(): Promise<QueryResult> {
      pool.calls += 1;
      return { rows, rowCount: rows.length } as QueryResult;
    },
    async connect(): Promise<PoolClient> {
      pool.calls += 1;
      return { release: () => undefined } as unknown as PoolClient;
    }
  };
  return pool;
}

function failingPool(code: string, message = "boom"): DbPool & { calls: number } {
  const pool = {
    calls: 0,
    async query(): Promise<QueryResult> {
      pool.calls += 1;
      throw Object.assign(new Error(message), { code });
    },
    async connect(): Promise<PoolClient> {
      pool.calls += 1;
      throw Object.assign(new Error(message), { code });
    }
  };
  return pool;
}

describe("database failover", () => {
  it("stays on the primary when it answers", async () => {
    const primary = okPool();
    const fallback = okPool();
    const pool = new FailoverPool(primary, fallback, () => undefined);
    const res = await pool.query("SELECT 1");
    expect(res.rows).toEqual([{ ok: 1 }]);
    expect(pool.activeRole).toBe("primary");
    expect(fallback.calls).toBe(0);
  });

  it("switches to the fallback when the primary is unreachable and stays there", async () => {
    const primary = failingPool("ECONNREFUSED");
    const fallback = okPool([{ from: "fallback" }]);
    const logs: string[] = [];
    const pool = new FailoverPool(primary, fallback, (line) => logs.push(line));

    const first = await pool.query("SELECT 1");
    expect(first.rows).toEqual([{ from: "fallback" }]);
    expect(pool.activeRole).toBe("fallback");
    expect(logs.join(" ")).toContain("switching to fallback");

    const primaryCalls = primary.calls;
    await pool.query("SELECT 1");
    expect(primary.calls).toBe(primaryCalls); // no automatic failback
  });

  it("fails when both databases are unreachable", async () => {
    const pool = new FailoverPool(
      failingPool("ECONNREFUSED"),
      failingPool("ENOTFOUND"),
      () => undefined
    );
    await expect(pool.query("SELECT 1")).rejects.toMatchObject({ code: "ENOTFOUND" });
    expect(pool.activeRole).toBe("fallback");
  });

  it("does not switch on query errors", async () => {
    const primary = failingPool("23505", "duplicate key value violates unique constraint");
    const fallback = okPool();
    const pool = new FailoverPool(primary, fallback, () => undefined);
    await expect(pool.query("INSERT ...")).rejects.toMatchObject({ code: "23505" });
    expect(pool.activeRole).toBe("primary");
    expect(fallback.calls).toBe(0);
  });

  it("does not retry a query lost mid-connection, but switches for later queries", async () => {
    const primary = failingPool("ECONNRESET", "Connection terminated unexpectedly");
    const fallback = okPool([{ from: "fallback" }]);
    const pool = new FailoverPool(primary, fallback, () => undefined);

    await expect(pool.query("INSERT ...")).rejects.toMatchObject({ code: "ECONNRESET" });
    expect(fallback.calls).toBe(0); // write not replayed
    expect(pool.activeRole).toBe("fallback");

    const res = await pool.query("SELECT 1");
    expect(res.rows).toEqual([{ from: "fallback" }]);
  });

  it("connect() falls back on checkout failure", async () => {
    const pool = new FailoverPool(
      failingPool("57P03", "the database system is starting up"),
      okPool(),
      () => undefined
    );
    const client = await pool.connect();
    expect(client).toBeTruthy();
    expect(pool.activeRole).toBe("fallback");
  });

  it("concurrent primary connect failures all retry on the fallback", async () => {
    const primary = failingPool("ECONNREFUSED");
    const fallback = okPool([{ from: "fallback" }]);
    const logs: string[] = [];
    const pool = new FailoverPool(primary, fallback, (line) => logs.push(line));

    const results = await Promise.all([
      pool.query("SELECT 1"),
      pool.query("SELECT 2"),
      pool.query("SELECT 3"),
      pool.query("SELECT 4"),
      pool.query("SELECT 5")
    ]);
    for (const res of results) expect(res.rows).toEqual([{ from: "fallback" }]);
    expect(primary.calls).toBe(5);
    expect(fallback.calls).toBe(5);
    expect(pool.activeRole).toBe("fallback");
    expect(logs).toHaveLength(1); // switch logged once, not per caller
  });

  it("concurrent connect() failures all retry on the fallback", async () => {
    const primary = failingPool("ETIMEDOUT", "connection timeout");
    const fallback = okPool();
    const pool = new FailoverPool(primary, fallback, () => undefined);

    const clients = await Promise.all([pool.connect(), pool.connect(), pool.connect()]);
    expect(clients).toHaveLength(3);
    expect(primary.calls).toBe(3);
    expect(fallback.calls).toBe(3);
    expect(pool.activeRole).toBe("fallback");
  });

  it("without a fallback, primary failures surface unchanged", async () => {
    const pool = new FailoverPool(failingPool("ECONNREFUSED"), undefined, () => undefined);
    await expect(pool.query("SELECT 1")).rejects.toMatchObject({ code: "ECONNREFUSED" });
    expect(pool.activeRole).toBe("primary");
  });
});

describe("ssl config", () => {
  it("verifies certificates for remote hosts by default", () => {
    expect(sslConfig("postgres://user:pass@db.example.com:5432/app"))
      .toEqual({ rejectUnauthorized: true });
    expect(sslConfig("postgres://user:pass@pooler.example.com:6543/app?sslmode=require"))
      .toEqual({ rejectUnauthorized: true });
  });

  it("verifies certificates when sslmode asks for it", () => {
    expect(sslConfig("postgres://user:pass@db.example.com/app?sslmode=verify-full"))
      .toEqual({ rejectUnauthorized: true });
  });

  it("stays plain for localhost and explicit sslmode=disable", () => {
    expect(sslConfig("postgres://user:pass@localhost:5432/app")).toBeUndefined();
    expect(sslConfig("postgres://user:pass@127.0.0.1:5432/app")).toBeUndefined();
    expect(sslConfig("postgres://user:pass@db.example.com/app?sslmode=disable"))
      .toBeUndefined();
  });
});
