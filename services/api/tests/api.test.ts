import request from "supertest";
import { createApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { JobsRepository } from "../src/modules/jobs/jobs.repository";

const config = { nodeEnv: "test" as const, port: 3000, corsOrigins: [] };

const stubRepository: JobsRepository = {
  async listGuestJobs(query) {
    return {
      jobs: [{
        id: "00000000-0000-4000-8000-000000000101",
        title: "Evening shop helper", category: "retail", description: "Help at counter",
        pay_amount_paise: 40000, pay_period: "day", area: "Tadipatri",
        starts_at: null, ends_at: null, status: "open",
        distance_m: query.lat === undefined ? null : 500,
        created_at: "2026-12-27T00:00:00.000Z"
      }],
      nextCursor: null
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

  it("lat without lng is rejected and limit is capped", async () => {
    const app = createApp(config, stubRepository);
    expect((await request(app).get("/api/v1/jobs?lat=14.9")).status).toBe(400);
    expect((await request(app).get("/api/v1/jobs?limit=500")).status).toBe(400);
  });

  it("unknown routes use the standard error shape", async () => {
    const res = await request(createApp(config, stubRepository)).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Route not found" } });
  });

  it("production config fails fast without DATABASE_URL", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/DATABASE_URL/);
  });
});
