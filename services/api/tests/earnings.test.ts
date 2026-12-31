import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import {
  PgEarningsRepository,
  decodeEarningsCursor,
  encodeEarningsCursor
} from "../src/modules/earnings/earnings.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const USER = "00000000-0000-4000-8000-000000002001";
const APP1 = "00000000-0000-4000-8000-000000002002";
const APP2 = "00000000-0000-4000-8000-000000002003";
const JOB = "00000000-0000-4000-8000-000000002004";
const SECRET = "earnings-test-secret-at-least-32-chars";

function historyRow(id: string, completedAt: string, paise: number) {
  return {
    application_id: id,
    job_id: JOB,
    job_title: "Shop helper",
    category: "shop_helper",
    area: "Tadipatri",
    employer_display_name: "Corner Store",
    pay_period: "shift",
    expected_amount_paise: paise,
    completed_at: new Date(completedAt)
  };
}

function fakePool(options: { deleted?: boolean; history?: unknown[] } = {}) {
  const queries: Array<{ text: string; params?: unknown[] }> = [];
  const run = async (text: string, params?: unknown[]) => {
    queries.push({ text, params });
    if (text.includes("FROM users WHERE id")) {
      return { rows: options.deleted ? [] : [{ id: USER }] };
    }
    if (text.includes("expected_total_paise")) {
      return { rows: [{ expected_total_paise: "90000", completed_jobs: 2 }] };
    }
    if (text.includes("generate_series")) {
      // Stand-in for the zero-filled 12-month series.
      return {
        rows: Array.from({ length: 12 }, (_, i) => ({
          month: `2026-${String(i + 1).padStart(2, "0")}`,
          expected_paise: i === 11 ? "90000" : "0",
          completed_jobs: i === 11 ? 2 : 0
        }))
      };
    }
    return {
      rows: options.history ?? [
        historyRow(APP1, "2026-12-30T10:00:00.000Z", 50000),
        historyRow(APP2, "2026-12-29T10:00:00.000Z", 40000)
      ]
    };
  };
  const pool = {
    query: run,
    connect: async () => ({ query: run, release: () => undefined })
  };
  return { pool: pool as unknown as DbPool, queries };
}

function appWith(pool: DbPool) {
  return createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
    undefined,
    { earningsRepository: new PgEarningsRepository(pool) }
  );
}

function token() {
  return signAccessToken(
    { id: USER, role: "worker", displayName: null, area: null },
    SECRET
  );
}

describe("earnings", () => {
  it("requires auth", async () => {
    const { pool } = fakePool();
    await request(appWith(pool)).get("/api/v1/me/earnings").expect(401);
  });

  it("returns expected (not paid) summary, 12 zero-filled months, history", async () => {
    const { pool, queries } = fakePool();
    const res = await request(appWith(pool))
      .get("/api/v1/me/earnings")
      .set("Authorization", `Bearer ${token()}`)
      .expect(200);
    const { summary, monthly, history } = res.body.data;
    expect(summary).toEqual({
      currency: "INR",
      status: "expected",
      payouts: "coming_soon",
      expected_total_paise: 90000,
      completed_jobs: 2
    });
    expect(monthly).toHaveLength(12);
    expect(monthly[0]).toEqual({
      month: "2026-01",
      expected_paise: 0,
      completed_jobs: 0
    });
    expect(monthly[11].expected_paise).toBe(90000);
    expect(history.items).toHaveLength(2);
    expect(history.items[0]).toMatchObject({
      application_id: APP1,
      pay_period: "shift",
      expected_amount_paise: 50000,
      status: "expected",
      completed_at: "2026-12-30T10:00:00.000Z"
    });
    expect(history.next_cursor).toBeNull();
    // No phone/address anywhere, and every query is scoped to the worker
    // and to completed applications only.
    expect(JSON.stringify(res.body)).not.toMatch(/phone|address/i);
    for (const q of queries.slice(1)) {
      expect(q.params?.[0]).toBe(USER);
      expect(q.text).toContain("a.status = 'completed'");
      expect(q.text).not.toMatch(/phone|location/i);
    }
  });

  it("empty history is honest zeros, not sample data", async () => {
    const { pool } = fakePool({ history: [] });
    const earnings = await new PgEarningsRepository(pool).getEarnings(USER, {
      limit: 20
    });
    expect(earnings.history).toEqual({ items: [], next_cursor: null });
  });

  it("cursor pages history and is validated", async () => {
    const rows = [
      historyRow(APP1, "2026-12-30T10:00:00.000Z", 50000),
      historyRow(APP2, "2026-12-29T10:00:00.000Z", 40000)
    ];
    const { pool, queries } = fakePool({ history: rows });
    const first = await new PgEarningsRepository(pool).getEarnings(USER, {
      limit: 1
    });
    expect(first.history.items).toHaveLength(1);
    expect(first.history.next_cursor).toBe(
      encodeEarningsCursor({ t: "2026-12-30T10:00:00.000Z", id: APP1 })
    );
    await new PgEarningsRepository(pool).getEarnings(USER, {
      limit: 1,
      cursor: first.history.next_cursor as string
    });
    const historyQuery = queries[queries.length - 1];
    expect(historyQuery.text).toContain(") < ($2::timestamptz, $3::uuid)");
    expect(historyQuery.params).toEqual([
      USER,
      "2026-12-30T10:00:00.000Z",
      APP1,
      2
    ]);
    expect(() => decodeEarningsCursor("not-a-cursor")).toThrow(
      expect.objectContaining({ status: 400 })
    );
    const { pool: pool2 } = fakePool();
    await request(appWith(pool2))
      .get("/api/v1/me/earnings?cursor=nope")
      .set("Authorization", `Bearer ${token()}`)
      .expect(400);
  });

  it("rejects bad limits and unknown query params", async () => {
    const { pool } = fakePool();
    for (const q of ["limit=0", "limit=51", "limit=abc", "worker_id=x"]) {
      await request(appWith(pool))
        .get(`/api/v1/me/earnings?${q}`)
        .set("Authorization", `Bearer ${token()}`)
        .expect(400);
    }
  });

  it("deleted account token cannot read earnings", async () => {
    const { pool } = fakePool({ deleted: true });
    await request(appWith(pool))
      .get("/api/v1/me/earnings")
      .set("Authorization", `Bearer ${token()}`)
      .expect(401);
  });
});
