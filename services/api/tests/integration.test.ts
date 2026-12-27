import { Pool } from "pg";
import { runMigrations } from "../src/migrate";
import { PgJobsRepository } from "../src/modules/jobs/jobs.repository";
import { runSeed } from "../src/seed";
import request from "supertest";
import { createApp } from "../src/app";
import { PgAuthRepository } from "../src/modules/auth/auth.repository";
import { randomUUID } from "node:crypto";
import { signAccessToken } from "../src/modules/auth/tokens";
import { PgProfilesRepository } from "../src/modules/profiles/profiles.repository";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb("postgres/postgis integration", () => {
  const url = testDatabaseUrl as string;

  beforeAll(async () => {
    await runMigrations(url);
    await runSeed(url);
  });

  it("creates the GiST index on jobs.location", async () => {
    const pool = new Pool({ connectionString: url });
    try {
      const res = await pool.query(
        "SELECT indexdef FROM pg_indexes WHERE indexname = 'jobs_location_gist'");
      expect(res.rowCount).toBe(1);
      expect(String(res.rows[0].indexdef)).toMatch(/gist/i);
    } finally { await pool.end(); }
  });

  it("nearby search returns inside-radius jobs ordered by distance, excludes outside", async () => {
    const pool = new Pool({ connectionString: url });
    try {
      const repo = new PgJobsRepository(pool);
      const { jobs } = await repo.listGuestJobs({
        lat: 14.9100, lng: 78.0130, radiusM: 5000, limit: 20
      });
      const titles = jobs.map((j) => j.title);
      expect(titles).toContain("Evening shop helper");
      expect(titles).not.toContain("Warehouse packing");
      const distances = jobs.map((j) => j.distance_m ?? 0);
      expect([...distances].sort((a, b) => a - b)).toEqual(distances);
      for (const job of jobs) {
        expect(job).not.toHaveProperty("phone_e164");
        expect(job.distance_m === null || job.distance_m % 100 === 0).toBe(true);
      }
    } finally { await pool.end(); }
  });

  it("auth: otp sign-in, me, refresh rotation and logout against real tables", async () => {
    const pool = new Pool({ connectionString: url });
    const sent: Array<{ phone: string; code: string }> = [];
    try {
      const app = createApp(
        { nodeEnv: "test", port: 3000, corsOrigins: [], databaseUrl: url,
          jwtSecret: "integration-test-secret-at-least-32-chars" },
        undefined,
        {
          authRepository: new PgAuthRepository(pool),
          otpSender: { async send(phone, code) { sent.push({ phone, code }); } }
        });
      const phone = "9812345678";
      await pool.query("DELETE FROM otp_challenges");
      const req = await request(app).post("/api/v1/auth/otp/request").send({ phone });
      expect(req.status).toBe(202);
      expect(sent).toHaveLength(1);
      const verify = await request(app).post("/api/v1/auth/otp/verify")
        .send({ phone, code: sent[0].code });
      expect(verify.status).toBe(200);
      expect(JSON.stringify(verify.body)).not.toContain(phone);
      const me = await request(app).get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${verify.body.access_token}`);
      expect(me.status).toBe(200);
      const rotated = await request(app).post("/api/v1/auth/refresh")
        .send({ refresh_token: verify.body.refresh_token });
      expect(rotated.status).toBe(200);
      expect((await request(app).post("/api/v1/auth/logout")
        .send({ refresh_token: rotated.body.refresh_token })).status).toBe(204);
      expect((await request(app).post("/api/v1/auth/refresh")
        .send({ refresh_token: rotated.body.refresh_token })).status).toBe(401);
      // Codes/tokens are hashed at rest.
      const stored = await pool.query(
        "SELECT code_hash FROM otp_challenges ORDER BY created_at DESC LIMIT 1");
      expect(stored.rows[0].code_hash).not.toContain(sent[0].code);
    } finally { await pool.end(); }
  });

  it("profile reads and updates only the authenticated user's existing profile fields", async () => {
    const pool = new Pool({ connectionString: url });
    const userId = randomUUID();
    const jwtSecret = "profile-integration-secret-at-least-32-chars";
    const phone = `+91${String(Date.now()).slice(-10)}`;
    try {
      await pool.query(
        `INSERT INTO users (id, phone_e164, role, display_name, area)
         VALUES ($1, $2, 'worker', 'Before Update', 'North')`,
        [userId, phone]
      );
      const token = signAccessToken({
        id: userId,
        role: "worker",
        displayName: "Before Update",
        area: "North"
      }, jwtSecret);
      const app = createApp(
        { nodeEnv: "test", port: 3000, corsOrigins: [], databaseUrl: url, jwtSecret },
        undefined,
        { profilesRepository: new PgProfilesRepository(pool) }
      );

      const before = await request(app).get("/api/v1/profile/me")
        .set("Authorization", `Bearer ${token}`);
      expect(before.status).toBe(200);
      expect(before.body.data).toMatchObject({
        id: userId, role: "worker", display_name: "Before Update", area: "North"
      });
      expect(before.body.data).not.toHaveProperty("phone_e164");

      const updated = await request(app).patch("/api/v1/profile/me")
        .set("Authorization", `Bearer ${token}`)
        .send({ display_name: "After Update", area: "Central" });
      expect(updated.status).toBe(200);
      expect(updated.body.data).toMatchObject({
        id: userId, role: "worker", display_name: "After Update", area: "Central"
      });

      const clearArea = await request(app).patch("/api/v1/profile/me")
        .set("Authorization", `Bearer ${token}`).send({ area: null });
      expect(clearArea.status).toBe(200);
      expect(clearArea.body.data.area).toBeNull();
      expect(clearArea.body.data.role).toBe("worker");
    } finally {
      await pool.query("DELETE FROM users WHERE id = $1", [userId]);
      await pool.end();
    }
  });
});

