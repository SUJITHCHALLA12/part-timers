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
import { PgApplicationsRepository } from "../src/modules/applications/applications.repository";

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
        expect(job.distance_m === null || job.distance_m % 500 === 0).toBe(true);
      }
    } finally { await pool.end(); }
  });

  it("nearby pagination uses snapped rounded distance keys without duplicating jobs", async () => {
    const pool = new Pool({ connectionString: url });
    const employerId = "00000000-0000-4000-8000-000000000001";
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const baseLng = 78.0130;
    const baseLat = 14.9100;
    try {
      for (const [index, id] of ids.entries()) {
        await pool.query(
          `INSERT INTO jobs (id, employer_id, title, category, description, pay_amount_paise,
                             pay_period, area, location, status)
           VALUES ($1, $2, $3, 'pagination-test', 'pagination fixture', 10000, 'hour', 'Tadipatri',
                   ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography, 'open')`,
          [id, employerId, `Pagination fixture ${index}`, baseLng + 0.001 * (index + 1), baseLat]
        );
      }

      const repo = new PgJobsRepository(pool);
      const query = { lat: baseLat, lng: baseLng, radiusM: 5000, category: 'pagination-test', limit: 1 };
      const first = await repo.listGuestJobs(query);
      const second = await repo.listGuestJobs({ ...query, cursor: first.nextCursor ?? undefined });
      const third = await repo.listGuestJobs({ ...query, cursor: second.nextCursor ?? undefined });
      const pageIds = [...first.jobs, ...second.jobs, ...third.jobs].map((job) => job.id);
      // The cursor must not carry an exact distance.
      const cursor = JSON.parse(Buffer.from(first.nextCursor ?? "", "base64url").toString("utf8"));
      expect(cursor.d % 100).toBe(0);

      expect(first.jobs).toHaveLength(1);
      expect(second.jobs).toHaveLength(1);
      expect(third.jobs).toHaveLength(1);
      expect(new Set(pageIds).size).toBe(3);
      expect(pageIds).toEqual(ids);
    } finally {
      await pool.query("DELETE FROM jobs WHERE id = ANY($1::uuid[])", [ids]);
      await pool.end();
    }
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
  it("auth races: parallel otp requests, verify and refresh stay atomic", async () => {
    const pool = new Pool({ connectionString: url, max: 10 });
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
      const phone = "9812345679";
      await pool.query("DELETE FROM otp_challenges");
      const requests = await Promise.all(Array.from({ length: 8 }, () =>
        request(app).post("/api/v1/auth/otp/request").send({ phone })));
      expect(requests.filter((r) => r.status === 202)).toHaveLength(1);
      expect(sent).toHaveLength(1);

      const verifies = await Promise.all(Array.from({ length: 4 }, () =>
        request(app).post("/api/v1/auth/otp/verify")
          .send({ phone, code: sent[0].code })));
      expect(verifies.filter((r) => r.status === 200)).toHaveLength(1);
      const winner = verifies.find((r) => r.status === 200)!;

      const refreshes = await Promise.all(Array.from({ length: 4 }, () =>
        request(app).post("/api/v1/auth/refresh")
          .send({ refresh_token: winner.body.refresh_token })));
      expect(refreshes.filter((r) => r.status === 200)).toHaveLength(1);
    } finally { await pool.end(); }
  });
  it("worker can apply, withdraw and reapply; owners and closed jobs are rejected", async () => {
    const pool = new Pool({ connectionString: url });
    const workerId = randomUUID();
    const ownerId = randomUUID();
    const jobId = randomUUID();
    const ownJobId = randomUUID();
    const closedJobId = randomUUID();
    const workerPhone = `+919${randomUUID().replace(/\\D/g, "").slice(0, 9)}`;
    const ownerPhone = `+919${randomUUID().replace(/\\D/g, "").slice(0, 9)}`;
    const jwtSecret = "applications-integration-secret-at-least-32-chars";
    const workerToken = signAccessToken({
      id: workerId, role: "worker", displayName: null, area: null
    }, jwtSecret);
    const ownerToken = signAccessToken({
      id: ownerId, role: "both", displayName: null, area: null
    }, jwtSecret);
    const jobIds = [jobId, ownJobId, closedJobId];

    try {
      await pool.query(
        `INSERT INTO users (id, phone_e164, role)
         VALUES ($1, $2, 'worker'), ($3, $4, 'both')`,
        [workerId, workerPhone, ownerId, ownerPhone]
      );
      const fixtures = [
        { id: jobId, employerId: "00000000-0000-4000-8000-000000000001", status: "open" },
        { id: ownJobId, employerId: ownerId, status: "open" },
        { id: closedJobId, employerId: "00000000-0000-4000-8000-000000000001", status: "closed" }
      ];
      for (const [index, job] of fixtures.entries()) {
        await pool.query(
          `INSERT INTO jobs (id, employer_id, title, category, description, pay_amount_paise,
                             pay_period, area, location, status)
           VALUES ($1, $2, $3, 'test', 'application fixture', 15000, 'hour', 'Tadipatri',
                   ST_SetSRID(ST_MakePoint(78.013 + $4 * 0.001, 14.91), 4326)::geography, $5)`,
          [job.id, job.employerId, `Application fixture ${index}`, index, job.status]
        );
      }

      const app = createApp(
        { nodeEnv: "test", port: 3000, corsOrigins: [], databaseUrl: url, jwtSecret },
        undefined,
        { applicationsRepository: new PgApplicationsRepository(pool) }
      );
      const apply = (id: string, token: string) => request(app)
        .post(`/api/v1/jobs/${id}/applications`)
        .set("Authorization", `Bearer ${token}`);

      const first = await apply(jobId, workerToken);
      expect(first.status).toBe(201);
      expect(first.body.data).toMatchObject({ job_id: jobId, status: "applied" });
      for (const privateField of ["worker_id", "employer_id", "phone_e164", "location", "lat", "lng"]) {
        expect(first.body.data).not.toHaveProperty(privateField);
      }

      const myApplications = await request(app).get("/api/v1/applications/me")
        .set("Authorization", `Bearer ${workerToken}`);
      expect(myApplications.status).toBe(200);
      expect(myApplications.body.data).toHaveLength(1);
      expect(myApplications.body.data[0]).toMatchObject({
        id: first.body.data.id,
        job_id: jobId,
        title: "Application fixture 0",
        category: "test",
        pay_amount_paise: 15000,
        pay_period: "hour",
        area: "Tadipatri",
        status: "applied"
      });
      for (const privateField of ["worker_id", "employer_id", "phone_e164", "location", "lat", "lng"]) {
        expect(myApplications.body.data[0]).not.toHaveProperty(privateField);
      }
      const ownerApplications = await request(app).get("/api/v1/applications/me")
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(ownerApplications.status).toBe(200);
      expect(ownerApplications.body.data).toEqual([]);

      const duplicate = await apply(jobId, workerToken);
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe("APPLICATION_EXISTS");

      const withdrawn = await request(app)
        .post(`/api/v1/applications/${first.body.data.id}/withdraw`)
        .set("Authorization", `Bearer ${workerToken}`);
      expect(withdrawn.status).toBe(200);
      expect(withdrawn.body.data.status).toBe("withdrawn");

      const historyAfterWithdrawal = await request(app).get("/api/v1/applications/me")
        .set("Authorization", `Bearer ${workerToken}`);
      expect(historyAfterWithdrawal.body.data).toHaveLength(1);
      expect(historyAfterWithdrawal.body.data[0].status).toBe("withdrawn");

      const withdrawAgain = await request(app)
        .post(`/api/v1/applications/${first.body.data.id}/withdraw`)
        .set("Authorization", `Bearer ${workerToken}`);
      expect(withdrawAgain.status).toBe(409);
      expect(withdrawAgain.body.error.code).toBe("APPLICATION_NOT_WITHDRAWABLE");

      const reapplied = await apply(jobId, workerToken);
      expect(reapplied.status).toBe(201);
      expect(reapplied.body.data.id).not.toBe(first.body.data.id);

      const ownJob = await apply(ownJobId, ownerToken);
      expect(ownJob.status).toBe(403);
      expect(ownJob.body.error.code).toBe("CANNOT_APPLY_TO_OWN_JOB");

      const closedJob = await apply(closedJobId, workerToken);
      expect(closedJob.status).toBe(409);
      expect(closedJob.body.error.code).toBe("JOB_NOT_OPEN");
    } finally {
      await pool.query(
        "DELETE FROM applications WHERE job_id = ANY($1::uuid[]) OR worker_id = ANY($2::uuid[])",
        [jobIds, [workerId, ownerId]]
      );
      await pool.query("DELETE FROM jobs WHERE id = ANY($1::uuid[])", [jobIds]);
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [[workerId, ownerId]]);
      await pool.end();
    }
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
  it("employer can create a job with PostGIS coordinates in longitude-latitude order", async () => {
    const pool = new Pool({ connectionString: url });
    const employerId = randomUUID();
    const phone = `+919${String(Math.floor(100_000_000 + Math.random() * 900_000_000))}`;
    const jwtSecret = "employer-job-create-integration-secret";
    const token = signAccessToken({
      id: employerId, role: "employer", displayName: "Local Shop", area: "Central"
    }, jwtSecret);
    let createdJobId: string | undefined;
    try {
      await pool.query(
        "INSERT INTO users (id, phone_e164, role) VALUES ($1, $2, 'employer')",
        [employerId, phone]
      );
      const app = createApp(
        { nodeEnv: "test", port: 3000, corsOrigins: [], databaseUrl: url, jwtSecret },
        undefined,
        { employerJobsRepository: new PgJobsRepository(pool) }
      );
      const response = await request(app).post("/api/v1/jobs")
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: "Evening stock helper",
          category: "retail",
          description: "Restock shelves and help at the counter.",
          pay_amount_paise: 25000,
          pay_period: "hour",
          area: "Central",
          lat: 14.91,
          lng: 78.013,
          starts_at: "2026-12-28T12:00:00.000Z",
          ends_at: "2026-12-28T16:00:00.000Z",
          shift_start_time: "17:00",
          shift_end_time: "21:00",
          pay_timing: "daily",
          headcount: 2
        });

      expect(response.status).toBe(201);
      const job = response.body.data;
      createdJobId = job.id;
      expect(job).toMatchObject({
        title: "Evening stock helper",
        pay_amount_paise: 25000,
        pay_period: "hour",
        area: "Central",
        shift_start_time: "17:00",
        shift_end_time: "21:00",
        pay_timing: "daily",
        headcount: 2,
        status: "open"
      });
      for (const privateField of ["employer_id", "location", "lat", "lng"]) {
        expect(job).not.toHaveProperty(privateField);
      }

      const stored = await pool.query(
        "SELECT ST_X(location::geometry) AS lng, ST_Y(location::geometry) AS lat FROM jobs WHERE id = $1",
        [createdJobId]
      );
      expect(Number(stored.rows[0].lng)).toBeCloseTo(78.013, 5);
      expect(Number(stored.rows[0].lat)).toBeCloseTo(14.91, 5);

      const publicJobs = await new PgJobsRepository(pool).listGuestJobs({
        lat: 14.91, lng: 78.013, radiusM: 5000, limit: 50
      });
      expect(publicJobs.jobs.some((candidate) => candidate.id === createdJobId)).toBe(true);
    } finally {
      if (createdJobId) await pool.query("DELETE FROM jobs WHERE id = $1", [createdJobId]);
      await pool.query("DELETE FROM users WHERE id = $1", [employerId]);
      await pool.end();
    }
  });

  it("offer/accept flow: no phone before acceptance, both sides after", async () => {
    const pool = new Pool({ connectionString: url });
    const workerId = randomUUID();
    const employerId = randomUUID();
    const jobId = randomUUID();
    const workerPhone = `+919${randomUUID().replace(/\D/g, "").slice(0, 9)}`;
    const employerPhone = `+919${randomUUID().replace(/\D/g, "").slice(0, 9)}`;
    const jwtSecret = "offer-flow-integration-secret-at-least-32";
    const workerToken = signAccessToken(
      { id: workerId, role: "worker", displayName: null, area: null }, jwtSecret);
    const employerToken = signAccessToken(
      { id: employerId, role: "employer", displayName: null, area: null }, jwtSecret);
    try {
      await pool.query(
        "INSERT INTO users (id, phone_e164, role) VALUES ($1, $2, 'worker'), ($3, $4, 'employer')",
        [workerId, workerPhone, employerId, employerPhone]
      );
      await pool.query(
        `INSERT INTO jobs (id, employer_id, title, category, description, pay_amount_paise,
                           pay_period, area, location, status, headcount)
         VALUES ($1, $2, 'Offer fixture', 'test', 'offer fixture', 15000, 'hour', 'Tadipatri',
                 ST_SetSRID(ST_MakePoint(78.013, 14.91), 4326)::geography, 'open', 1)`,
        [jobId, employerId]
      );
      const app = createApp(
        { nodeEnv: "test", port: 3000, corsOrigins: [], databaseUrl: url, jwtSecret },
        undefined,
        { applicationsRepository: new PgApplicationsRepository(pool) }
      );
      const applied = await request(app).post(`/api/v1/jobs/${jobId}/applications`)
        .set("Authorization", `Bearer ${workerToken}`);
      expect(applied.status).toBe(201);
      const applicationId = applied.body.data.id;
      const setStatus = (status: string) => request(app)
        .patch(`/api/v1/applications/${applicationId}/status`)
        .set("Authorization", `Bearer ${employerToken}`).send({ status });
      const contact = (token: string) => request(app)
        .get(`/api/v1/applications/${applicationId}/contact`)
        .set("Authorization", `Bearer ${token}`);

      // No direct hire, no offer before shortlisting, no phone yet.
      expect((await setStatus("hired")).status).toBe(400);
      expect((await setStatus("offered")).status).toBe(409);
      expect((await contact(workerToken)).status).toBe(409);
      expect((await contact(employerToken)).status).toBe(409);

      expect((await setStatus("shortlisted")).body.data.status).toBe("shortlisted");
      expect((await setStatus("offered")).body.data.status).toBe("offered");
      // Offered is not accepted: still no phone for either side.
      const offeredContact = await contact(workerToken);
      expect(offeredContact.status).toBe(409);
      expect(JSON.stringify(offeredContact.body)).not.toContain(employerPhone);
      expect((await contact(employerToken)).status).toBe(409);

      const accepted = await request(app)
        .post(`/api/v1/applications/${applicationId}/offer/accept`)
        .set("Authorization", `Bearer ${workerToken}`);
      expect(accepted.status).toBe(200);
      expect(accepted.body.data.status).toBe("hired");

      const workerContact = await contact(workerToken);
      expect(workerContact.status).toBe(200);
      expect(workerContact.body.data.contact_phone).toBe(employerPhone);
      const employerContact = await contact(employerToken);
      expect(employerContact.status).toBe(200);
      expect(employerContact.body.data.contact_phone).toBe(workerPhone);

      const events = await pool.query(
        "SELECT event, actor_id FROM application_events WHERE application_id = $1 ORDER BY created_at, id",
        [applicationId]
      );
      expect(events.rows.map((r: { event: string }) => r.event)).toEqual([
        "offered", "offer_accepted", "contact_revealed", "contact_revealed"
      ]);
    } finally {
      await pool.query(
        "DELETE FROM application_events WHERE application_id IN (SELECT id FROM applications WHERE job_id = $1)",
        [jobId]
      );
      await pool.query("DELETE FROM applications WHERE job_id = $1", [jobId]);
      await pool.query("DELETE FROM jobs WHERE id = $1", [jobId]);
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [[workerId, employerId]]);
      await pool.end();
    }
  });
});
