import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { PgNotificationsRepository } from "../src/modules/notifications/notifications.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const USER = "00000000-0000-4000-8000-000000001001";
const NOTE = "00000000-0000-4000-8000-000000001002";
const SECRET = "notifications-test-secret-at-least-32c";

function fakePool(ownerMatches = true) {
  const queries: Array<{ text: string; params?: unknown[] }> = [];
  const row = {
    id: NOTE, type: "offer_received", title: "You have a job offer",
    body: "Accept to share contact details.", job_id: null,
    application_id: null, read_at: null,
    created_at: new Date("2026-12-29T00:00:00.000Z")
  };
  const run = async (text: string, params?: unknown[]) => {
    queries.push({ text, params });
    if (text.includes("count(*)")) return { rows: [{ count: 3 }] };
    if (text.includes("UPDATE notifications SET read_at = COALESCE")) {
      return { rows: ownerMatches ? [row] : [] };
    }
    if (text.includes("UPDATE notifications")) return { rows: [], rowCount: 3 };
    return { rows: [row] };
  };
  const pool = { query: run, connect: async () => ({ query: run, release: () => undefined }) };
  return { pool: pool as unknown as DbPool, queries };
}

describe("notifications", () => {
  it("list is capped and scoped to the user", async () => {
    const { pool, queries } = fakePool();
    const list = await new PgNotificationsRepository(pool).list(USER, 500);
    expect(list).toHaveLength(1);
    expect(queries[0].params).toEqual([USER, 50]);
  });

  it("another user's notification cannot be marked read", async () => {
    const { pool } = fakePool(false);
    await expect(new PgNotificationsRepository(pool).markRead(USER, NOTE))
      .rejects.toMatchObject({ status: 404 });
  });

  it("routes require auth and report unread count", async () => {
    const { pool } = fakePool();
    const app = createApp(
      { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
      undefined,
      { notificationsRepository: new PgNotificationsRepository(pool) }
    );
    await request(app).get("/api/v1/notifications").expect(401);
    const token = signAccessToken(
      { id: USER, role: "worker", displayName: null, area: null }, SECRET);
    const res = await request(app).get("/api/v1/notifications/unread-count")
      .set("Authorization", `Bearer ${token}`).expect(200);
    expect(res.body.data.unread).toBe(3);
  });
});
