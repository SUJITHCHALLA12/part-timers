import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { PgJobsRepository } from "../src/modules/jobs/jobs.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const EMPLOYER = "00000000-0000-4000-8000-000000000701";
const OUTSIDER = "00000000-0000-4000-8000-000000000702";
const JOB = "00000000-0000-4000-8000-000000000703";
const NEW_JOB = "00000000-0000-4000-8000-000000000704";
const SECRET = "employer-edit-repost-secret-32-chars";

function fakePool(status: string, hiredCount = 0) {
  const queries: Array<{ text: string; params?: unknown[] }> = [];
  const run = async (text: string, params?: unknown[]) => {
    queries.push({ text, params });
    if (text.includes("hired_count")) {
      return { rows: [{
        employer_id: EMPLOYER, status, starts_at: null, ends_at: null,
        hired_count: hiredCount
      }] };
    }
    if (text.includes("SELECT employer_id, status, category, title, description FROM jobs")) {
      return { rows: [{
        employer_id: EMPLOYER, status, category: "Shop helper",
        title: "Stock helper", description: ""
      }] };
    }
    if (text.includes("INSERT INTO jobs")) return { rows: [{ id: NEW_JOB }] };
    if (text.includes("COUNT(a.id)")) {
      return { rows: [{
        id: params?.[0], title: "Stock helper", category: "shop_helper",
        description: "", pay_amount_paise: 40000, pay_period: "day",
        area: "Central", starts_at: null, ends_at: null, headcount: 2,
        status: text.includes("GROUP BY") && status !== "open" ? "open" : status,
        created_at: new Date("2026-12-29T00:00:00.000Z"), applicant_count: 0
      }] };
    }
    return { rows: [] };
  };
  const pool = { query: run, connect: async () => ({ query: run, release: () => undefined }) };
  return { pool: pool as unknown as DbPool, queries };
}

describe("employer edit/repost", () => {
  it("edits an open job and rejects closed, outsider and low headcount", async () => {
    const open = fakePool("open");
    const edited = await new PgJobsRepository(open.pool)
      .editJob(JOB, EMPLOYER, { title: "Evening stock helper" });
    expect(edited.id).toBe(JOB);
    expect(open.queries.some((q) => q.text.startsWith("UPDATE jobs SET title"))).toBe(true);

    // Editing with a display label stores the canonical slug, same
    // as create; the label must not leak back into the row.
    const relabel = fakePool("open");
    await new PgJobsRepository(relabel.pool)
      .editJob(JOB, EMPLOYER, { category: "Cooking / Kitchen" });
    const update = relabel.queries.find((q) => q.text.startsWith("UPDATE jobs SET category"));
    expect(update?.params).toEqual([JOB, "cooking"]);

    await expect(new PgJobsRepository(fakePool("closed").pool)
      .editJob(JOB, EMPLOYER, { title: "Nope nope" }))
      .rejects.toMatchObject({ status: 409, code: "JOB_NOT_EDITABLE" });
    await expect(new PgJobsRepository(fakePool("open").pool)
      .editJob(JOB, OUTSIDER, { title: "Nope nope" }))
      .rejects.toMatchObject({ status: 403 });
    await expect(new PgJobsRepository(fakePool("open", 2).pool)
      .editJob(JOB, EMPLOYER, { headcount: 1 }))
      .rejects.toMatchObject({ status: 409, code: "HEADCOUNT_BELOW_HIRED" });
  });

  it("reposts a closed job as a fresh open clone; open job rejected", async () => {
    const closed = fakePool("closed");
    const reposted = await new PgJobsRepository(closed.pool).repostJob(JOB, EMPLOYER);
    expect(reposted.id).toBe(NEW_JOB);
    const insert = closed.queries.find((q) => q.text.includes("INSERT INTO jobs"));
    expect(insert?.text).toContain("NULL, NULL, shift_start_time, shift_end_time,");
    expect(insert?.text).toContain("pay_timing, headcount, 'open'");
    // A legacy label on the closed job is normalised in the clone.
    expect(insert?.params).toEqual([JOB, "shop_helper"]);

    await expect(new PgJobsRepository(fakePool("open").pool).repostJob(JOB, EMPLOYER))
      .rejects.toMatchObject({ status: 409, code: "JOB_STILL_OPEN" });
  });

  it("routes validate input and require employer role", async () => {
    const { pool } = fakePool("closed");
    const app = createApp(
      { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
      undefined,
      { employerJobsRepository: new PgJobsRepository(pool) }
    );
    const employer = signAccessToken(
      { id: EMPLOYER, role: "employer", displayName: null, area: null }, SECRET);
    const worker = signAccessToken(
      { id: OUTSIDER, role: "worker", displayName: null, area: null }, SECRET);

    await request(app).patch(`/api/v1/jobs/${JOB}`)
      .set("Authorization", `Bearer ${employer}`).send({}).expect(400);
    await request(app).patch(`/api/v1/jobs/${JOB}`)
      .set("Authorization", `Bearer ${employer}`).send({ lat: 14.9 }).expect(400);
    await request(app).post(`/api/v1/jobs/${JOB}/repost`)
      .set("Authorization", `Bearer ${worker}`).expect(403);
    const res = await request(app).post(`/api/v1/jobs/${JOB}/repost`)
      .set("Authorization", `Bearer ${employer}`).expect(201);
    expect(res.body.data.id).toBe(NEW_JOB);
  });
});
