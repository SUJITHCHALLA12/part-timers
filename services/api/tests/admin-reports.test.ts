import request from "supertest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { DbPool } from "../src/db";
import { PgAdminReportsRepository } from "../src/modules/admin-reports/admin-reports.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const ADMIN = "00000000-0000-4000-8000-000000002001";
const USER = "00000000-0000-4000-8000-000000002002";
const REPORT = "00000000-0000-4000-8000-000000002003";
const SECRET = "admin-reports-test-secret-at-least-32c";

function fakePool(opts: { active?: boolean; found?: boolean } = {}) {
  const queries: Array<{ text: string; params?: unknown[] }> = [];
  const row = {
    id: REPORT, reporter_id: USER, reported_user_id: USER, job_id: null,
    application_id: null, reason: "spam", details: "looks fake",
    status: "open", review_note: null, reviewed_by: null, reviewed_at: null,
    created_at: new Date("2026-12-31T00:00:00.000Z")
  };
  const run = async (text: string, params?: unknown[]) => {
    queries.push({ text, params });
    if (text.includes("FROM users")) {
      return { rows: opts.active === false ? [] : [{ "?column?": 1 }] };
    }
    if (text.includes("UPDATE reports")) {
      if (opts.found === false) return { rows: [] };
      return { rows: [{ ...row, status: params?.[1], review_note: params?.[3] ?? null,
        reviewed_by: params?.[2], reviewed_at: new Date("2026-12-31T01:00:00.000Z") }] };
    }
    return { rows: [row] };
  };
  const pool = { query: run, connect: async () => ({ query: run, release: () => undefined }) };
  return { pool: pool as unknown as DbPool, queries };
}

function appWith(pool: DbPool, adminUserIds: string[] = [ADMIN]) {
  return createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET, adminUserIds },
    undefined,
    { adminReportsRepository: new PgAdminReportsRepository(pool) }
  );
}
const tokenFor = (id: string) =>
  signAccessToken({ id, role: "worker", displayName: null, area: null }, SECRET);

describe("admin report review", () => {
  it("non-admin and empty allowlist get 404, unauthenticated gets 401", async () => {
    const { pool } = fakePool();
    const app = appWith(pool);
    await request(app).get("/api/v1/admin/reports").expect(401);
    const res = await request(app).get("/api/v1/admin/reports")
      .set("Authorization", `Bearer ${tokenFor(USER)}`).expect(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    await request(app).patch(`/api/v1/admin/reports/${REPORT}`)
      .set("Authorization", `Bearer ${tokenFor(USER)}`)
      .send({ status: "dismissed" }).expect(404);
    // Even the would-be admin is locked out when the allowlist is empty.
    await request(appWith(pool, [])).get("/api/v1/admin/reports")
      .set("Authorization", `Bearer ${tokenFor(ADMIN)}`).expect(404);
  });

  it("admin lists open reports by default and filters by status", async () => {
    const { pool, queries } = fakePool();
    const app = appWith(pool);
    const auth = { Authorization: `Bearer ${tokenFor(ADMIN)}` };
    const res = await request(app).get("/api/v1/admin/reports").set(auth).expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ id: REPORT, status: "open", reason: "spam" });
    expect(JSON.stringify(res.body)).not.toMatch(/phone/i);
    await request(app).get("/api/v1/admin/reports?status=actioned&limit=5")
      .set(auth).expect(200);
    const selects = queries.filter((q) => q.text.includes("FROM reports"));
    expect(selects[0].params).toEqual(["open", 20]);
    expect(selects[1].params).toEqual(["actioned", 5]);
    await request(app).get("/api/v1/admin/reports?status=nope").set(auth).expect(400);
    await request(app).get("/api/v1/admin/reports?limit=51").set(auth).expect(400);
    await request(app).get("/api/v1/admin/reports?extra=1").set(auth).expect(400);
  });

  it("admin review records status, note and audit reviewer/at", async () => {
    const { pool, queries } = fakePool();
    const app = appWith(pool);
    const res = await request(app).patch(`/api/v1/admin/reports/${REPORT}`)
      .set("Authorization", `Bearer ${tokenFor(ADMIN)}`)
      .send({ status: "actioned", note: "Listing removed" }).expect(200);
    expect(res.body.data).toMatchObject({
      status: "actioned", review_note: "Listing removed", reviewed_by: ADMIN
    });
    expect(res.body.data.reviewed_at).toBe("2026-12-31T01:00:00.000Z");
    const update = queries.find((q) => q.text.includes("UPDATE reports"));
    expect(update?.params).toEqual([REPORT, "actioned", ADMIN, "Listing removed"]);
    expect(update?.text).toContain("reviewed_at = now()");
  });

  it("review rejects open/unknown status, long note and extra fields", async () => {
    const { pool } = fakePool();
    const app = appWith(pool);
    const auth = { Authorization: `Bearer ${tokenFor(ADMIN)}` };
    for (const body of [
      { status: "open" }, { status: "closed" }, { note: "x" },
      { status: "reviewed", note: "x".repeat(501) },
      { status: "reviewed", reviewed_by: USER }
    ]) {
      await request(app).patch(`/api/v1/admin/reports/${REPORT}`)
        .set(auth).send(body).expect(400);
    }
    await request(app).patch("/api/v1/admin/reports/not-a-uuid")
      .set(auth).send({ status: "reviewed" }).expect(400);
  });

  it("missing report 404s and a deleted admin account gets 404", async () => {
    const missing = appWith(fakePool({ found: false }).pool);
    const res = await request(missing).patch(`/api/v1/admin/reports/${REPORT}`)
      .set("Authorization", `Bearer ${tokenFor(ADMIN)}`)
      .send({ status: "dismissed" }).expect(404);
    expect(res.body.error.code).toBe("REPORT_NOT_FOUND");
    const deleted = appWith(fakePool({ active: false }).pool);
    await request(deleted).get("/api/v1/admin/reports")
      .set("Authorization", `Bearer ${tokenFor(ADMIN)}`).expect(404);
  });

  it("ADMIN_USER_IDS parses UUIDs and rejects junk", () => {
    expect(loadConfig({ ADMIN_USER_IDS: ` ${ADMIN.toUpperCase()},${ADMIN} ` }).adminUserIds)
      .toEqual([ADMIN]);
    expect(loadConfig({}).adminUserIds).toEqual([]);
    expect(() => loadConfig({ ADMIN_USER_IDS: "not-a-uuid" })).toThrow(/ADMIN_USER_IDS/);
  });
});
