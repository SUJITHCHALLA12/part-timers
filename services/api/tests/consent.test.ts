import { readFileSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { signAccessToken } from "../src/modules/auth/tokens";
import {
  CURRENT_CONSENT_VERSION,
  PgConsentRepository
} from "../src/modules/consent/consent.repository";

const USER = "00000000-0000-4000-8000-000000003001";
const SECRET = "consent-test-secret-at-least-32-chars";
const ACCEPTED_AT = new Date("2026-12-31T10:00:00.000Z");

/** Stateful stand-in for the consent queries only. */
function fakePool(options: { deleted?: boolean } = {}) {
  let acceptedAt: Date | null = null;
  const run = async (text: string) => {
    if (text.includes("LEFT JOIN user_consents")) {
      return { rows: options.deleted ? [] : [{ accepted_at: acceptedAt }] };
    }
    if (text.includes("FROM users WHERE id")) {
      return { rows: options.deleted ? [] : [{ id: USER }] };
    }
    if (text.includes("INSERT INTO user_consents")) {
      if (acceptedAt) return { rows: [] };
      acceptedAt = ACCEPTED_AT;
      return { rows: [{ accepted_at: acceptedAt }] };
    }
    if (text.includes("SELECT accepted_at FROM user_consents")) {
      return { rows: [{ accepted_at: acceptedAt }] };
    }
    return { rows: [] };
  };
  const pool = {
    query: run,
    connect: async () => ({ query: run, release: () => undefined })
  };
  return pool as unknown as DbPool;
}

function appWith(pool: DbPool) {
  return createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
    undefined,
    { consentRepository: new PgConsentRepository(pool) }
  );
}

const auth = () => `Bearer ${signAccessToken(
  { id: USER, role: "worker", displayName: null, area: null }, SECRET)}`;

describe("consent versioning", () => {
  it("requires auth", async () => {
    const app = appWith(fakePool());
    await request(app).get("/api/v1/me/consent").expect(401);
    await request(app).post("/api/v1/me/consent/accept")
      .send({ version: CURRENT_CONSENT_VERSION }).expect(401);
  });

  it("reports needs_acceptance before accepting, then accepted", async () => {
    const app = appWith(fakePool());
    const before = await request(app).get("/api/v1/me/consent")
      .set("Authorization", auth()).expect(200);
    expect(before.body.data).toEqual({
      current_version: CURRENT_CONSENT_VERSION,
      reference: ["/terms", "/privacy", "/safety"],
      accepted: false,
      accepted_at: null,
      needs_acceptance: true
    });

    const accepted = await request(app).post("/api/v1/me/consent/accept")
      .set("Authorization", auth())
      .send({ version: CURRENT_CONSENT_VERSION }).expect(201);
    expect(accepted.body.data.accepted).toBe(true);
    expect(accepted.body.data.needs_acceptance).toBe(false);
    expect(accepted.body.data.accepted_at).toBe(ACCEPTED_AT.toISOString());

    const after = await request(app).get("/api/v1/me/consent")
      .set("Authorization", auth()).expect(200);
    expect(after.body.data.accepted).toBe(true);
    expect(after.body.data.accepted_at).toBe(ACCEPTED_AT.toISOString());
  });

  it("re-accepting the current version is idempotent (200, same time)", async () => {
    const app = appWith(fakePool());
    await request(app).post("/api/v1/me/consent/accept")
      .set("Authorization", auth())
      .send({ version: CURRENT_CONSENT_VERSION }).expect(201);
    const again = await request(app).post("/api/v1/me/consent/accept")
      .set("Authorization", auth())
      .send({ version: CURRENT_CONSENT_VERSION }).expect(200);
    expect(again.body.data.accepted_at).toBe(ACCEPTED_AT.toISOString());
  });

  it("rejects a stale or unknown version with 409", async () => {
    const app = appWith(fakePool());
    for (const version of ["2026-01-01", "v999"]) {
      const res = await request(app).post("/api/v1/me/consent/accept")
        .set("Authorization", auth()).send({ version }).expect(409);
      expect(res.body.error.code).toBe("CONSENT_VERSION_STALE");
    }
    const status = await request(app).get("/api/v1/me/consent")
      .set("Authorization", auth()).expect(200);
    expect(status.body.data.needs_acceptance).toBe(true);
  });

  it("rejects unknown fields and a missing version", async () => {
    const app = appWith(fakePool());
    await request(app).post("/api/v1/me/consent/accept")
      .set("Authorization", auth())
      .send({ version: CURRENT_CONSENT_VERSION, user_id: USER }).expect(400);
    await request(app).post("/api/v1/me/consent/accept")
      .set("Authorization", auth()).send({}).expect(400);
  });

  it("deleted account token gets 401 on status and accept", async () => {
    const app = appWith(fakePool({ deleted: true }));
    await request(app).get("/api/v1/me/consent")
      .set("Authorization", auth()).expect(401);
    await request(app).post("/api/v1/me/consent/accept")
      .set("Authorization", auth())
      .send({ version: CURRENT_CONSENT_VERSION }).expect(401);
  });

  it("migration 0015 seeds the current version constant", () => {
    const sql = readFileSync(
      path.join(__dirname, "..", "migrations",
        "0015_consent_versioning.sql"), "utf8");
    expect(sql).toContain(`'${CURRENT_CONSENT_VERSION}'`);
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS user_consents");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS consent_versions");
  });
});
