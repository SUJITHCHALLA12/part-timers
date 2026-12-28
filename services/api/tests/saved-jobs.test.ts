import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { PgSavedJobsRepository } from "../src/modules/saved-jobs/saved-jobs.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const WORKER = "00000000-0000-4000-8000-000000000901";
const EMPLOYER = "00000000-0000-4000-8000-000000000902";
const JOB = "00000000-0000-4000-8000-000000000903";
const SECRET = "saved-jobs-test-secret-at-least-32-chars";

function fakePool(jobExists = true) {
  const queries: string[] = [];
  const run = async (text: string) => {
    queries.push(text);
    if (text.includes("SELECT employer_id FROM jobs")) {
      return { rows: jobExists ? [{ employer_id: EMPLOYER }] : [] };
    }
    if (text.includes("FROM saved_jobs")) {
      return { rows: [{
        id: JOB, title: "Helper", category: "shop_helper", description: "",
        pay_amount_paise: 40000, pay_period: "day", area: "Central",
        starts_at: null, ends_at: null, status: "closed",
        created_at: new Date("2026-12-29T00:00:00.000Z"), headcount: 1,
        employer_name: "Shop", applicant_count: 2,
        saved_at: new Date("2026-12-29T01:00:00.000Z"),
        phone_e164: "+919999999999"
      }] };
    }
    return { rows: [] };
  };
  const pool = { query: run, connect: async () => ({ query: run, release: () => undefined }) };
  return { pool: pool as unknown as DbPool, queries };
}

describe("saved jobs", () => {
  it("save is idempotent, own job and missing job rejected", async () => {
    const { pool, queries } = fakePool();
    const repo = new PgSavedJobsRepository(pool);
    await expect(repo.save(WORKER, JOB)).resolves.toEqual({ saved: true });
    expect(queries.some((q) => q.includes("ON CONFLICT (user_id, job_id) DO NOTHING"))).toBe(true);
    await expect(repo.save(EMPLOYER, JOB)).rejects.toMatchObject({ status: 403 });
    await expect(new PgSavedJobsRepository(fakePool(false).pool).save(WORKER, JOB))
      .rejects.toMatchObject({ status: 404 });
    await expect(repo.unsave(WORKER, JOB)).resolves.toEqual({ saved: false });
  });

  it("list keeps closed jobs with status and never leaks phone", async () => {
    const { pool } = fakePool();
    const list = await new PgSavedJobsRepository(pool).list(WORKER);
    expect(list[0].status).toBe("closed");
    expect(JSON.stringify(list)).not.toContain("+919999999999");
  });

  it("routes require auth", async () => {
    const { pool } = fakePool();
    const app = createApp(
      { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
      undefined,
      { savedJobsRepository: new PgSavedJobsRepository(pool) }
    );
    await request(app).post(`/api/v1/jobs/${JOB}/save`).expect(401);
    const token = signAccessToken(
      { id: WORKER, role: "worker", displayName: null, area: null }, SECRET);
    const res = await request(app).get("/api/v1/me/saved-jobs")
      .set("Authorization", `Bearer ${token}`).expect(200);
    expect(res.body.data[0].id).toBe(JOB);
  });
});
