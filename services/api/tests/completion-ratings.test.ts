import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import {
  PgApplicationsRepository,
  canRate,
  canRecordOutcome,
  type ApplicationStatus
} from "../src/modules/applications/applications.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const WORKER = "00000000-0000-4000-8000-000000000601";
const EMPLOYER = "00000000-0000-4000-8000-000000000602";
const OUTSIDER = "00000000-0000-4000-8000-000000000603";
const JOB = "00000000-0000-4000-8000-000000000604";
const APPLICATION = "00000000-0000-4000-8000-000000000605";
const SECRET = "completion-ratings-test-secret-32-chars";

function fakePool(status: ApplicationStatus, options: { alreadyRated?: boolean } = {}) {
  const queries: Array<{ text: string; params?: unknown[] }> = [];
  const run = async (text: string, params?: unknown[]) => {
    queries.push({ text, params });
    if (text.includes("SELECT a.job_id, a.worker_id")) {
      return { rows: [{
        job_id: JOB, worker_id: WORKER,
        application_status: status, employer_id: EMPLOYER
      }] };
    }
    if (text.includes("SELECT a.worker_id, j.employer_id")) {
      return { rows: [{ worker_id: WORKER, employer_id: EMPLOYER }] };
    }
    if (text.includes("UPDATE applications")) {
      return { rows: [{
        id: APPLICATION, job_id: JOB, status: params?.[1],
        created_at: new Date("2026-12-29T00:00:00.000Z")
      }] };
    }
    if (text.includes("INSERT INTO ratings")) {
      if (options.alreadyRated) return { rows: [] };
      return { rows: [{
        id: "00000000-0000-4000-8000-000000000606",
        application_id: APPLICATION, rater_id: params?.[2],
        ratee_id: params?.[3], score: params?.[4], comment: params?.[5],
        created_at: new Date("2026-12-29T00:00:00.000Z")
      }] };
    }
    if (text.includes("FROM ratings")) {
      return { rows: [{
        id: "00000000-0000-4000-8000-000000000606",
        application_id: APPLICATION, rater_id: EMPLOYER, ratee_id: WORKER,
        score: 5, comment: null, created_at: new Date("2026-12-29T00:00:00.000Z")
      }] };
    }
    return { rows: [] };
  };
  const pool = {
    query: run,
    connect: async () => ({ query: run, release: () => undefined })
  } as unknown as DbPool;
  return { pool, queries };
}

describe("outcome and rating rules", () => {
  it("either party completes a hire; only the employer marks no-show", () => {
    expect(canRecordOutcome("hired", "completed", true)).toBe(true);
    expect(canRecordOutcome("hired", "completed", false)).toBe(true);
    expect(canRecordOutcome("hired", "no_show", true)).toBe(true);
    expect(canRecordOutcome("hired", "no_show", false)).toBe(false);
    for (const from of ["applied", "offered", "completed", "no_show"] as const) {
      expect(canRecordOutcome(from, "completed", true)).toBe(false);
    }
  });

  it("only completed work can be rated", () => {
    expect(canRate("completed")).toBe(true);
    for (const from of ["hired", "no_show", "offered"] as const) {
      expect(canRate(from)).toBe(false);
    }
  });
});

describe("completion and ratings repository", () => {
  it("employer marks no-show and logs the event", async () => {
    const { pool, queries } = fakePool("hired");
    const result = await new PgApplicationsRepository(pool)
      .recordOutcome(APPLICATION, EMPLOYER, "no_show");
    expect(result.status).toBe("no_show");
    expect(queries.some((q) => q.text.includes("application_events"))).toBe(true);
  });

  it("worker cannot mark no-show, outsider cannot complete", async () => {
    const { pool } = fakePool("hired");
    const repo = new PgApplicationsRepository(pool);
    await expect(repo.recordOutcome(APPLICATION, WORKER, "no_show"))
      .rejects.toMatchObject({ status: 409 });
    await expect(repo.recordOutcome(APPLICATION, OUTSIDER, "completed"))
      .rejects.toMatchObject({ status: 403 });
  });

  it("rating updates the ratee summary and rejects a second rating", async () => {
    const { pool, queries } = fakePool("completed");
    const rating = await new PgApplicationsRepository(pool)
      .rate(APPLICATION, EMPLOYER, 5, "Great work");
    expect(rating.ratee_id).toBe(WORKER);
    expect(queries.some((q) => q.text.includes("rating_count = rating_count + 1"))).toBe(true);

    const dup = fakePool("completed", { alreadyRated: true });
    await expect(new PgApplicationsRepository(dup.pool).rate(APPLICATION, WORKER, 4, null))
      .rejects.toMatchObject({ status: 409, code: "ALREADY_RATED" });
  });

  it("rating a hire that is not completed is rejected", async () => {
    const { pool } = fakePool("hired");
    await expect(new PgApplicationsRepository(pool).rate(APPLICATION, WORKER, 5, null))
      .rejects.toMatchObject({ status: 409, code: "RATING_NOT_AVAILABLE" });
  });
});

describe("completion and ratings routes", () => {
  function app(status: ApplicationStatus) {
    const { pool } = fakePool(status);
    return createApp(
      { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
      undefined,
      { applicationsRepository: new PgApplicationsRepository(pool) }
    );
  }
  const token = (id: string, role: "worker" | "employer") =>
    signAccessToken({ id, role, displayName: null, area: null }, SECRET);

  it("validates score range and requires auth", async () => {
    await request(app("completed"))
      .post(`/api/v1/applications/${APPLICATION}/rating`)
      .set("Authorization", `Bearer ${token(EMPLOYER, "employer")}`)
      .send({ score: 6 })
      .expect(400);
    await request(app("completed"))
      .post(`/api/v1/applications/${APPLICATION}/outcome`)
      .send({ outcome: "completed" })
      .expect(401);
  });

  it("worker confirms completion, then rates the employer", async () => {
    const done = await request(app("hired"))
      .post(`/api/v1/applications/${APPLICATION}/outcome`)
      .set("Authorization", `Bearer ${token(WORKER, "worker")}`)
      .send({ outcome: "completed" })
      .expect(200);
    expect(done.body.data.status).toBe("completed");

    const rated = await request(app("completed"))
      .post(`/api/v1/applications/${APPLICATION}/rating`)
      .set("Authorization", `Bearer ${token(WORKER, "worker")}`)
      .send({ score: 4 })
      .expect(201);
    expect(rated.body.data.ratee_id).toBe(EMPLOYER);
  });
});
