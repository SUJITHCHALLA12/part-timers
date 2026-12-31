import { readFileSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { signAccessToken } from "../src/modules/auth/tokens";
import {
  MAX_CERTIFICATES, PgCertificatesRepository
} from "../src/modules/certificates/certificates.repository";
import {
  ownWorkerProfile, publicWorkerProfile
} from "../src/modules/profiles/profiles-v1.routes";
import type { WorkerProfileRecord } from
  "../src/modules/profiles/profiles-v1.repository";

const WORKER = "00000000-0000-4000-8000-000000001001";
const OTHER = "00000000-0000-4000-8000-000000001002";
const SECRET = "certificates-test-secret-at-least-32-chars";
const NOW = new Date("2026-12-31T10:00:00.000Z");

interface Row {
  id: string; user_id: string; name: string; issuer: string;
  year: number; verified: boolean; created_at: Date; updated_at: Date;
}

/** Stateful stand-in for the certificate queries only. */
function fakePool(deleted: string[] = []) {
  const rows: Row[] = [];
  let seq = 0;
  const duplicate = (userId: string, name: string, issuer: string,
      year: number, exceptId?: string) => rows.some((r) =>
    r.user_id === userId && r.id !== exceptId &&
    r.name.toLowerCase() === name.toLowerCase() &&
    r.issuer.toLowerCase() === issuer.toLowerCase() && r.year === year);
  const uniqueError = () => Object.assign(new Error("duplicate"), { code: "23505" });

  const run = async (text: string, params: unknown[] = []) => {
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(text)) return { rows: [] };
    if (text.includes("FROM users WHERE id")) {
      return { rows: deleted.includes(String(params[0]))
        ? [] : [{ id: params[0] }] };
    }
    if (text.includes("COUNT(*)")) {
      return { rows: [{ n: rows.filter((r) => r.user_id === params[0]).length }] };
    }
    if (text.includes("INSERT INTO worker_certificates")) {
      const [userId, name, issuer, year] =
        params as [string, string, string, number];
      if (duplicate(userId, name, issuer, year)) throw uniqueError();
      seq += 1;
      const row: Row = {
        id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
        user_id: userId, name, issuer, year, verified: false,
        created_at: NOW, updated_at: NOW
      };
      rows.push(row);
      return { rows: [row] };
    }
    if (text.includes("UPDATE worker_certificates")) {
      const [id, userId, name, issuer, year] =
        params as [string, string, string | null, string | null, number | null];
      const row = rows.find((r) => r.id === id && r.user_id === userId);
      if (!row) return { rows: [] };
      const next = {
        name: name ?? row.name, issuer: issuer ?? row.issuer,
        year: year ?? row.year
      };
      if (duplicate(userId, next.name, next.issuer, next.year, id)) {
        throw uniqueError();
      }
      Object.assign(row, next, { verified: false, updated_at: NOW });
      return { rows: [row] };
    }
    if (text.includes("DELETE FROM worker_certificates")) {
      const index = rows.findIndex(
        (r) => r.id === params[0] && r.user_id === params[1]);
      if (index < 0) return { rows: [] };
      rows.splice(index, 1);
      return { rows: [{ id: params[0] }] };
    }
    if (text.includes("FROM worker_certificates")) {
      return { rows: rows.filter((r) => r.user_id === params[0])
        .sort((a, b) => b.year - a.year) };
    }
    return { rows: [] };
  };
  const pool = {
    query: run,
    connect: async () => ({ query: run, release: () => undefined })
  };
  return { pool: pool as unknown as DbPool, rows };
}

function appWith(pool: DbPool) {
  return createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
    undefined,
    { certificatesRepository: new PgCertificatesRepository(pool) }
  );
}
const auth = (id = WORKER) => `Bearer ${signAccessToken(
  { id, role: "worker", displayName: null, area: null }, SECRET)}`;
const badge = { name: "Food Safety Basics", issuer: "City Institute", year: 2025 };

describe("certificate badges", () => {
  it("requires auth on every route", async () => {
    const app = appWith(fakePool().pool);
    const id = "00000000-0000-4000-8000-000000000001";
    await request(app).get("/api/v1/me/certificates").expect(401);
    await request(app).post("/api/v1/me/certificates").send(badge).expect(401);
    await request(app).patch(`/api/v1/me/certificates/${id}`)
      .send({ year: 2024 }).expect(401);
    await request(app).delete(`/api/v1/me/certificates/${id}`).expect(401);
  });

  it("creates an unverified badge and lists it on the worker profile", async () => {
    const app = appWith(fakePool().pool);
    const created = await request(app).post("/api/v1/me/certificates")
      .set("Authorization", auth()).send(badge).expect(201);
    expect(created.body.data).toMatchObject({
      ...badge, verified: false, verification_label: "unverified"
    });

    const listed = await request(app).get("/api/v1/me/certificates")
      .set("Authorization", auth()).expect(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].id).toBe(created.body.data.id);

    const record = {
      user_id: WORKER, display_name: "Ananya Reddy", locality: "Old Town",
      pincode: "515411", travel_radius_km: 5, categories: ["cooking"],
      languages: ["telugu"], skills: [], experience_level: "some",
      about: null, education: null, expected_daily_pay_paise: null,
      has_two_wheeler: null, has_smartphone: null, has_driving_licence: null,
      availability: [], certificates: listed.body.data
    } as WorkerProfileRecord;
    expect(ownWorkerProfile(record).certificates[0].verification_label)
      .toBe("unverified");
    const publicView = publicWorkerProfile(record);
    expect(publicView.certificates[0]).toMatchObject(
      { name: badge.name, verified: false });
    expect(publicView).not.toHaveProperty("pincode");
  });

  it("rejects verified, file, id-number and other extra fields", async () => {
    const app = appWith(fakePool().pool);
    for (const extra of [{ verified: true }, { file_url: "x" },
      { aadhaar: "123412341234" }, { user_id: OTHER },
      { credential_number: "ABC123" }]) {
      await request(app).post("/api/v1/me/certificates")
        .set("Authorization", auth()).send({ ...badge, ...extra }).expect(400);
    }
    for (const bad of [{ ...badge, name: "  " }, { ...badge, issuer: "" },
      { ...badge, year: 2999 }, { ...badge, year: 1800 },
      { ...badge, year: 2025.5 }, { name: badge.name }]) {
      await request(app).post("/api/v1/me/certificates")
        .set("Authorization", auth()).send(bad).expect(400);
    }
    const listed = await request(app).get("/api/v1/me/certificates")
      .set("Authorization", auth()).expect(200);
    expect(listed.body.data).toEqual([]);
  });

  it("caps badges at 10 and rejects duplicates", async () => {
    const { pool } = fakePool();
    const repo = new PgCertificatesRepository(pool);
    for (let i = 0; i < MAX_CERTIFICATES; i += 1) {
      await repo.create(WORKER,
        { name: `Course ${i}`, issuer: "Institute", year: 2020 + i });
    }
    await expect(repo.create(WORKER,
      { name: "One More", issuer: "Institute", year: 2025 }))
      .rejects.toMatchObject({ status: 409, code: "CERTIFICATE_LIMIT" });

    const app = appWith(fakePool().pool);
    await request(app).post("/api/v1/me/certificates")
      .set("Authorization", auth()).send(badge).expect(201);
    const dup = await request(app).post("/api/v1/me/certificates")
      .set("Authorization", auth())
      .send({ ...badge, name: badge.name.toLowerCase() }).expect(409);
    expect(dup.body.error.code).toBe("CERTIFICATE_DUPLICATE");
  });

  it("update and delete are own-only; editing resets verified", async () => {
    const { pool, rows } = fakePool();
    const app = appWith(pool);
    const created = await request(app).post("/api/v1/me/certificates")
      .set("Authorization", auth()).send(badge).expect(201);
    const id = created.body.data.id as string;
    rows[0].verified = true; // as ops would set it directly

    await request(app).patch(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth(OTHER)).send({ year: 2024 }).expect(404);
    await request(app).delete(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth(OTHER)).expect(404);
    await request(app).patch(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth()).send({}).expect(400);
    await request(app).patch(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth()).send({ verified: true }).expect(400);

    const updated = await request(app).patch(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth()).send({ year: 2024 }).expect(200);
    expect(updated.body.data).toMatchObject({
      year: 2024, verified: false, verification_label: "unverified"
    });

    await request(app).delete(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth()).expect(200);
    await request(app).delete(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth()).expect(404);
  });

  it("deleted account token gets 401 on read and writes", async () => {
    const app = appWith(fakePool([WORKER]).pool);
    const id = "00000000-0000-4000-8000-000000000001";
    await request(app).get("/api/v1/me/certificates")
      .set("Authorization", auth()).expect(401);
    await request(app).post("/api/v1/me/certificates")
      .set("Authorization", auth()).send(badge).expect(401);
    await request(app).patch(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth()).send({ year: 2024 }).expect(401);
    await request(app).delete(`/api/v1/me/certificates/${id}`)
      .set("Authorization", auth()).expect(401);
  });

  it("migration 0017 stores name/issuer/year only, unverified by default", () => {
    const sql = readFileSync(
      path.join(__dirname, "..", "migrations",
        "0017_certificate_badges.sql"), "utf8");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS worker_certificates");
    expect(sql).toContain("verified BOOLEAN NOT NULL DEFAULT false");
    expect(sql).not.toMatch(/BYTEA|file_url|credential_number/i);
  });
});
