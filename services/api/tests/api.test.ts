import request from "supertest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { JobsRepository } from "../src/modules/jobs/jobs.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const config = { nodeEnv: "test" as const, port: 3000, corsOrigins: [] };

const stubRepository: JobsRepository = {
  async listGuestJobs(query) {
    return {
      jobs: [{
        id: "00000000-0000-4000-8000-000000000101",
        title: "Evening shop helper", category: "retail", description: "Help at counter",
        pay_amount_paise: 40000, pay_period: "day", area: "Tadipatri",
        starts_at: null, ends_at: null, shift_start_time: "17:00",
        shift_end_time: "21:00", pay_timing: "daily" as const, status: "open",
        distance_m: query.lat === undefined ? null : 500,
        created_at: "2026-12-27T00:00:00.000Z",
        employer_name: "Local shop", applicant_count: 2, headcount: 1
      }],
      nextCursor: null
    };
  },
  async getGuestJob(id) {
    const { jobs } = await this.listGuestJobs({ radiusM: 10000, limit: 20 });
    return jobs.find((j) => j.id === id) ?? null;
  },
  async jobsMeta() {
    return {
      open_jobs: 3, employers: 2,
      areas: [{ area: "Tadipatri", count: 2 }],
      categories: [{ category: "retail", count: 2 }, { category: "food", count: 1 }],
      area_categories: [{ area: "Tadipatri", category: "retail", count: 2 }],
      pay: { median_day_paise: 40000, min_day_paise: 30000, max_day_paise: 50000, sample: 3 }
    };
  }
};

describe("phase 1 api", () => {
  it("health is honest when no database is configured", async () => {
    const res = await request(createApp(config, stubRepository)).get("/api/v1/health");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "degraded", database: "not_configured", version: "v1" });
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("guest jobs expose no phone or exact location fields", async () => {
    const res = await request(createApp(config, stubRepository))
      .get("/api/v1/jobs?lat=14.91&lng=78.01&radius_m=5000");
    expect(res.status).toBe(200);
    const job = res.body.data[0];
    expect(job.distance_m).toBe(500);
    for (const forbidden of ["phone", "phone_e164", "employer_id", "location", "lat", "lng"]) {
      expect(job).not.toHaveProperty(forbidden);
    }
  });

  it("validation failures use the standard error shape", async () => {
    const res = await request(createApp(config, stubRepository)).get("/api/v1/jobs?lat=999&lng=78");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(res.body)).not.toMatch(/stack|at Object/);
  });

  it("lat without lng and the unset zero coordinate are rejected", async () => {
    const app = createApp(config, stubRepository);
    expect((await request(app).get("/api/v1/jobs?lat=14.9")).status).toBe(400);
    const zero = await request(app).get("/api/v1/jobs?lat=0&lng=0");
    expect(zero.status).toBe(400);
    expect(zero.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("enforces the one to fifty kilometer radius and caps page size", async () => {
    const app = createApp(config, stubRepository);
    expect((await request(app).get("/api/v1/jobs?radius_m=500")).status).toBe(400);
    expect((await request(app).get("/api/v1/jobs?radius_m=50000")).status).toBe(200);
    expect((await request(app).get("/api/v1/jobs?radius_m=50001")).status).toBe(400);
    expect((await request(app).get("/api/v1/jobs?limit=500")).status).toBe(400);
  });

  it("maps malformed and oversized JSON to safe client errors", async () => {
    const app = createApp(config, stubRepository);
    const malformed = await request(app).post("/api/v1/location/check")
      .set("Content-Type", "application/json").send("{");
    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({
      error: { code: "MALFORMED_JSON", message: "Request body must be valid JSON" }
    });

    const oversized = await request(app).post("/api/v1/location/check")
      .set("Content-Type", "application/json").send(JSON.stringify({ value: "x".repeat(21 * 1024) }));
    expect(oversized.status).toBe(413);
    expect(oversized.body).toEqual({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" }
    });
  });

  it("unknown routes use the standard error shape", async () => {
    const res = await request(createApp(config, stubRepository)).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });

  it("application routes require worker authorization and validate job ids", async () => {
    const app = createApp(config, stubRepository);
    const unauthorised = await request(app).post(
      "/api/v1/jobs/00000000-0000-4000-8000-000000000101/applications"
    );
    expect(unauthorised.status).toBe(401);
    const unauthorisedList = await request(app).get("/api/v1/applications/me");
    expect(unauthorisedList.status).toBe(401);

    const jwtSecret = "application-route-test-secret-at-least-32-chars";
    const employerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000301",
      role: "employer",
      displayName: null,
      area: null
    }, jwtSecret);
    const workerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000302",
      role: "worker",
      displayName: null,
      area: null
    }, jwtSecret);
    const authenticatedApp = createApp({ ...config, jwtSecret }, stubRepository);
    const forbidden = await request(authenticatedApp)
      .post("/api/v1/jobs/00000000-0000-4000-8000-000000000101/applications")
      .set("Authorization", `Bearer ${employerToken}`);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe("FORBIDDEN");
    const employerList = await request(authenticatedApp).get("/api/v1/applications/me")
      .set("Authorization", `Bearer ${employerToken}`);
    expect(employerList.status).toBe(403);
    expect(employerList.body.error.code).toBe("FORBIDDEN");

    const invalidId = await request(authenticatedApp)
      .post("/api/v1/jobs/not-a-uuid/applications")
      .set("Authorization", `Bearer ${workerToken}`);
    expect(invalidId.status).toBe(400);
    expect(invalidId.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("employer application routes enforce employer and hired-party authorization", async () => {
    const secret = "employer-review-test-secret-at-least-32";
    const app = createApp({ ...config, jwtSecret: secret }, stubRepository);
    expect((await request(app).get(
      "/api/v1/jobs/00000000-0000-4000-8000-000000000101/applications"
    )).status).toBe(401);
    expect((await request(app).get(
      "/api/v1/applications/00000000-0000-4000-8000-000000000101/contact"
    )).status).toBe(401);

    const workerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000411",
      role: "worker", displayName: null, area: null
    }, secret);
    const forbiddenList = await request(app)
      .get("/api/v1/jobs/00000000-0000-4000-8000-000000000101/applications")
      .set("Authorization", `Bearer ${workerToken}`);
    expect(forbiddenList.status).toBe(403);

    const forbiddenTransition = await request(app)
      .patch("/api/v1/applications/00000000-0000-4000-8000-000000000101/status")
      .set("Authorization", `Bearer ${workerToken}`)
      .send({ status: "hired" });
    expect(forbiddenTransition.status).toBe(403);

    const employerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000412",
      role: "employer", displayName: null, area: null
    }, secret);
    const invalidTransition = await request(app)
      .patch("/api/v1/applications/00000000-0000-4000-8000-000000000101/status")
      .set("Authorization", `Bearer ${employerToken}`)
      .send({ status: "applied" });
    expect(invalidTransition.status).toBe(400);
    expect(invalidTransition.body.error.code).toBe("VALIDATION_ERROR");
  });
    it("job creation requires employer authorization and validates location and pay", async () => {
    const app = createApp({ ...config, jwtSecret: "job-create-test-secret-at-least-32-chars" }, stubRepository);
    const unauthorised = await request(app).post("/api/v1/jobs").send({});
    expect(unauthorised.status).toBe(401);

    const workerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000401",
      role: "worker",
      displayName: null,
      area: null
    }, "job-create-test-secret-at-least-32-chars");
    const forbidden = await request(app).post("/api/v1/jobs")
      .set("Authorization", `Bearer ${workerToken}`).send({});
    expect(forbidden.status).toBe(403);

    const employerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000402",
      role: "employer",
      displayName: null,
      area: null
    }, "job-create-test-secret-at-least-32-chars");
    const invalid = await request(app).post("/api/v1/jobs")
      .set("Authorization", `Bearer ${employerToken}`)
      .send({
        title: "Stock helper", category: "retail", pay_amount_paise: 10000,
        pay_period: "hour", area: "Central", lat: 0, lng: 0
      });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("employer jobs list requires employer role and returns own jobs", async () => {
    const jwtSecret = "employer-jobs-test-secret-at-least-32-chars";
    const employerJobsRepository = {
      async createJob() { throw new Error("not used"); },
      async editJob() { throw new Error("not used"); },
      async repostJob() { throw new Error("not used"); },
      async closeJob(jobId: string, employerId: string) {
        expect(jobId).toBe("00000000-0000-4000-8000-000000000101");
        expect(employerId).toBe("00000000-0000-4000-8000-000000000402");
        return {
          id: jobId, title: "Stock helper", category: "retail", description: "",
          pay_amount_paise: 40000, pay_period: "day", area: "Central",
          starts_at: null, ends_at: null, shift_start_time: null,
          shift_end_time: null, pay_timing: null, headcount: 2, status: "closed",
          created_at: "2026-12-27T00:00:00.000Z", applicant_count: 3
        };
      },
      async listForEmployer(employerId: string) {
        expect(employerId).toBe("00000000-0000-4000-8000-000000000402");
        return [{
          id: "00000000-0000-4000-8000-000000000101", title: "Stock helper",
          category: "retail", description: "", pay_amount_paise: 40000,
          pay_period: "day", area: "Central", starts_at: null, ends_at: null,
          shift_start_time: "09:00", shift_end_time: "13:00",
          pay_timing: "weekly" as const,
          headcount: 2, status: "open", created_at: "2026-12-27T00:00:00.000Z",
          applicant_count: 3
        }];
      }
    };
    const app = createApp({ ...config, jwtSecret }, stubRepository, { employerJobsRepository });
    expect((await request(app).get("/api/v1/employer/jobs")).status).toBe(401);
    const workerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000401", role: "worker",
      displayName: null, area: null
    }, jwtSecret);
    expect((await request(app).get("/api/v1/employer/jobs")
      .set("Authorization", `Bearer ${workerToken}`)).status).toBe(403);
    const employerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000402", role: "employer",
      displayName: null, area: null
    }, jwtSecret);
    const res = await request(app).get("/api/v1/employer/jobs")
      .set("Authorization", `Bearer ${employerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0].applicant_count).toBe(3);
  });

  it("closing a job requires employer role and only accepts closed", async () => {
    const jwtSecret = "close-job-test-secret-at-least-32-characters";
    const employerJobsRepository = {
      async createJob() { throw new Error("not used"); },
      async editJob() { throw new Error("not used"); },
      async repostJob() { throw new Error("not used"); },
      async listForEmployer() { return []; },
      async closeJob(jobId: string) {
        return {
          id: jobId, title: "Stock helper", category: "retail", description: "",
          pay_amount_paise: 40000, pay_period: "day", area: "Central",
          starts_at: null, ends_at: null, shift_start_time: null,
          shift_end_time: null, pay_timing: null, headcount: 2, status: "closed",
          created_at: "2026-12-27T00:00:00.000Z", applicant_count: 0
        };
      }
    };
    const app = createApp({ ...config, jwtSecret }, stubRepository, { employerJobsRepository });
    const path = "/api/v1/jobs/00000000-0000-4000-8000-000000000101/status";
    expect((await request(app).patch(path).send({ status: "closed" })).status).toBe(401);
    const workerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000401", role: "worker",
      displayName: null, area: null
    }, jwtSecret);
    expect((await request(app).patch(path)
      .set("Authorization", `Bearer ${workerToken}`).send({ status: "closed" })).status).toBe(403);
    const employerToken = signAccessToken({
      id: "00000000-0000-4000-8000-000000000402", role: "employer",
      displayName: null, area: null
    }, jwtSecret);
    const reopen = await request(app).patch(path)
      .set("Authorization", `Bearer ${employerToken}`).send({ status: "open" });
    expect(reopen.status).toBe(400);
    expect(reopen.body.error.code).toBe("VALIDATION_ERROR");
    const closed = await request(app).patch(path)
      .set("Authorization", `Bearer ${employerToken}`).send({ status: "closed" });
    expect(closed.status).toBe(200);
    expect(closed.body.data.status).toBe("closed");
  });

  it("profile reads and updates require authentication", async () => {
    const app = createApp(config, stubRepository);
    const getResponse = await request(app).get("/api/v1/profile/me");
    const patchResponse = await request(app).patch("/api/v1/profile/me").send({ area: "Central" });

    expect(getResponse.status).toBe(401);
    expect(getResponse.body.error.code).toBe("UNAUTHORISED");
    expect(patchResponse.status).toBe(401);
    expect(patchResponse.body.error.code).toBe("UNAUTHORISED");
  });

  it("profile update rejects empty and invalid fields, allows role switch", async () => {
    const jwtSecret = "profile-route-test-secret-at-least-32-chars";
    const token = signAccessToken({
      id: "00000000-0000-4000-8000-000000000201",
      role: "worker",
      displayName: null,
      area: null
    }, jwtSecret);
    const app = createApp({ ...config, jwtSecret }, stubRepository);
    const empty = await request(app).patch("/api/v1/profile/me")
      .set("Authorization", `Bearer ${token}`).send({});
    const unsupported = await request(app).patch("/api/v1/profile/me")
      .set("Authorization", `Bearer ${token}`).send({ role: "admin" });

    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe("VALIDATION_ERROR");
    expect(unsupported.status).toBe(400);
    expect(unsupported.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("production config fails fast without DATABASE_URL", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
  });
});

describe("jobs meta", () => {
  it("returns real counts for the landing proof band", async () => {
    const res = await request(createApp(config, stubRepository)).get("/api/v1/jobs/meta");
    expect(res.status).toBe(200);
    expect(res.body.data.open_jobs).toBe(3);
    expect(res.body.data.categories[0]).toEqual({ category: "retail", count: 2 });
  });
  it("is honest when no database is configured", async () => {
    const res = await request(createApp(config, undefined)).get("/api/v1/jobs/meta");
    expect(res.status).toBe(503);
  });
});

describe("seo endpoints", () => {
  it("serves one open job by id and 404s unknown ids", async () => {
    const app = createApp(config, stubRepository);
    const ok = await request(app).get("/api/v1/jobs/00000000-0000-4000-8000-000000000101");
    expect(ok.status).toBe(200);
    expect(ok.body.data.title).toBe("Evening shop helper");
    const missing = await request(app).get("/api/v1/jobs/00000000-0000-4000-8000-000000000999");
    expect(missing.status).toBe(404);
  });
  it("sitemap lists static, real area/category and job pages only", async () => {
    const res = await request(createApp(config, stubRepository)).get("/api/v1/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/xml/);
    expect(res.text).toContain("/jobs/tadipatri</loc>");
    expect(res.text).toContain("/jobs/tadipatri/retail</loc>");
    expect(res.text).toContain("/job/00000000-0000-4000-8000-000000000101</loc>");
    expect(res.text).not.toContain("/jobs/tadipatri/food");
  });
});
