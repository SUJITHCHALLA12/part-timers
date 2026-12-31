import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { signAccessToken } from "../src/modules/auth/tokens";
import { containsContactDetails } from "../src/modules/jobs/contact-filter";
import {
  PgJobsRepository, type CreateJobInput, type EmployerJob
} from "../src/modules/jobs/jobs.repository";

const EMPLOYER = "00000000-0000-4000-8000-000000000801";
const JOB = "00000000-0000-4000-8000-000000000802";
const SECRET = "job-post-v2-test-secret-at-least-32-chars";

const validJob = {
  title: "Evening shop helper", category: "shop_helper",
  description: "Help at the counter and restock shelves.",
  pay_amount_paise: 40000, pay_period: "day", area: "Central",
  lat: 14.91, lng: 78.013,
  shift_start_time: "17:00", shift_end_time: "21:00",
  pay_timing: "daily", headcount: 1
};

function employerToken(): string {
  return signAccessToken(
    { id: EMPLOYER, role: "employer", displayName: null, area: null }, SECRET);
}

function stubApp(created: CreateJobInput[]) {
  const employerJobsRepository = {
    async createJob(_employerId: string, input: CreateJobInput) {
      created.push(input);
      return {
        id: JOB, title: input.title, category: input.category,
        description: input.description, pay_amount_paise: input.pay_amount_paise,
        pay_period: input.pay_period, area: input.area,
        starts_at: null, ends_at: null,
        shift_start_time: input.shift_start_time,
        shift_end_time: input.shift_end_time, pay_timing: input.pay_timing,
        headcount: input.headcount, status: "open" as const,
        created_at: "2026-12-31T00:00:00.000Z"
      };
    },
    async editJob(_jobId: string, _employerId: string, input: Partial<CreateJobInput>) {
      return {
        id: JOB, title: input.title ?? "Evening shop helper",
        category: "shop_helper", description: "", pay_amount_paise: 40000,
        pay_period: "day", area: "Central", starts_at: null, ends_at: null,
        shift_start_time: input.shift_start_time ?? null,
        shift_end_time: input.shift_end_time ?? null,
        pay_timing: input.pay_timing ?? null,
        headcount: 1, status: "open",
        created_at: "2026-12-31T00:00:00.000Z", applicant_count: 0
      } satisfies EmployerJob;
    },
    async listForEmployer() { return []; },
    async closeJob() { throw new Error("not used"); },
    async repostJob() { throw new Error("not used"); }
  };
  return createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
    undefined, { employerJobsRepository });
}

describe("contact filter", () => {
  it("rejects Indian mobile numbers in common formats", () => {
    for (const text of [
      "Call 9876543210 to apply",
      "Call +91 98765 43210",
      "Call +919876543210",
      "Call 91-98765-43210",
      "Call 09876543210",
      "Call 0 98765 43210",
      "WhatsApp 98765.43210",
      "Ring 9 8 7 6 5 4 3 2 1 0",
      "Landline 040-12345678",
      "nine eight seven six five four three two one zero"
    ]) {
      expect(containsContactDetails(text)).toBe(true);
    }
  });

  it("rejects emails, handles and messaging links", () => {
    for (const text of [
      "Mail shop.owner@example.com",
      "Pay to shopowner@okbank",
      "Message wa.me/919876543210",
      "WhatsApp me at @shopowner",
      "See chat.whatsapp.com/abc123"
    ]) {
      expect(containsContactDetails(text)).toBe(true);
    }
  });

  it("leaves pay, timings, dates and pincodes alone", () => {
    for (const text of [
      "Pay 500 per day, shift 9:30 to 5:30",
      "2 helpers @ 500/day near 515001",
      "Start 31/12/2026, 6 days a week",
      "Salary 15000-20000 per month",
      "WhatsApp required for shift updates",
      "Need one helper for two counters, three shelves",
      "Evening shift 17:00-21:00, weekly pay"
    ]) {
      expect(containsContactDetails(text)).toBe(false);
    }
  });
});

describe("job post v2 create", () => {
  it("requires shift time and pay timing on a new post", async () => {
    const app = stubApp([]);
    for (const missing of ["shift_start_time", "shift_end_time", "pay_timing"]) {
      const body: Record<string, unknown> = { ...validJob };
      delete body[missing];
      const res = await request(app).post("/api/v1/jobs")
        .set("Authorization", `Bearer ${employerToken()}`).send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("rejects bad shift times, equal bounds and unknown pay timing", async () => {
    const app = stubApp([]);
    for (const patch of [
      { shift_start_time: "5pm" },
      { shift_start_time: "24:00" },
      { shift_end_time: "21:60" },
      { shift_start_time: "17:00", shift_end_time: "17:00" },
      { pay_timing: "fortnightly" }
    ]) {
      const res = await request(app).post("/api/v1/jobs")
        .set("Authorization", `Bearer ${employerToken()}`)
        .send({ ...validJob, ...patch });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("accepts a night shift and returns shift/pay timing", async () => {
    const created: CreateJobInput[] = [];
    const res = await request(stubApp(created)).post("/api/v1/jobs")
      .set("Authorization", `Bearer ${employerToken()}`)
      .send({ ...validJob, shift_start_time: "22:00", shift_end_time: "06:00",
              pay_timing: "end_of_shift" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      shift_start_time: "22:00", shift_end_time: "06:00",
      pay_timing: "end_of_shift"
    });
    expect(created[0].pay_timing).toBe("end_of_shift");
  });

  it("rejects contact details in title or description", async () => {
    const app = stubApp([]);
    for (const patch of [
      { title: "Helper, call 9876543210" },
      { description: "WhatsApp +91 98765 43210 to apply" },
      { description: "Mail shop@example.com" }
    ]) {
      const res = await request(app).post("/api/v1/jobs")
        .set("Authorization", `Bearer ${employerToken()}`)
        .send({ ...validJob, ...patch });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("CONTACT_DETAILS_NOT_ALLOWED");
      expect(res.body.error.message).toContain("after a hire is confirmed");
    }
  });
});

describe("job post v2 edit", () => {
  it("grandfathers legacy posts but requires shift bounds together", async () => {
    const app = stubApp([]);
    const legacyEdit = await request(app).patch(`/api/v1/jobs/${JOB}`)
      .set("Authorization", `Bearer ${employerToken()}`)
      .send({ title: "Evening stock helper" });
    expect(legacyEdit.status).toBe(200);
    expect(legacyEdit.body.data.shift_start_time).toBeNull();
    expect(legacyEdit.body.data.pay_timing).toBeNull();

    const halfShift = await request(app).patch(`/api/v1/jobs/${JOB}`)
      .set("Authorization", `Bearer ${employerToken()}`)
      .send({ shift_start_time: "17:00" });
    expect(halfShift.status).toBe(400);

    const filled = await request(app).patch(`/api/v1/jobs/${JOB}`)
      .set("Authorization", `Bearer ${employerToken()}`)
      .send({ shift_start_time: "17:00", shift_end_time: "21:00",
              pay_timing: "weekly" });
    expect(filled.status).toBe(200);
    expect(filled.body.data).toMatchObject({
      shift_start_time: "17:00", shift_end_time: "21:00", pay_timing: "weekly"
    });
  });

  it("rejects contact details added by an edit", async () => {
    const res = await request(stubApp([])).patch(`/api/v1/jobs/${JOB}`)
      .set("Authorization", `Bearer ${employerToken()}`)
      .send({ description: "Call 98765 43210" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("CONTACT_DETAILS_NOT_ALLOWED");
  });
});

describe("job post v2 repository", () => {
  function fakePool() {
    const queries: Array<{ text: string; params?: unknown[] }> = [];
    const run = async (text: string, params?: unknown[]) => {
      queries.push({ text, params });
      if (text.includes("hired_count")) {
        return { rows: [{ employer_id: EMPLOYER, status: "open",
          starts_at: null, ends_at: null, hired_count: 0 }] };
      }
      if (text.includes("COUNT(a.id)")) {
        return { rows: [{
          id: JOB, title: "Evening shop helper", category: "shop_helper",
          description: "", pay_amount_paise: 40000, pay_period: "day",
          area: "Central", starts_at: null, ends_at: null,
          shift_start_time: null, shift_end_time: null, pay_timing: null,
          headcount: 1, status: "open",
          created_at: new Date("2026-12-31T00:00:00.000Z"), applicant_count: 0
        }] };
      }
      return { rows: [] };
    };
    const pool = { query: run,
      connect: async () => ({ query: run, release: () => undefined }) };
    return { pool: pool as unknown as DbPool, queries };
  }

  it("edit of a legacy job without the new fields keeps nulls", async () => {
    const { pool, queries } = fakePool();
    const edited = await new PgJobsRepository(pool)
      .editJob(JOB, EMPLOYER, { title: "Evening stock helper" });
    expect(edited.shift_start_time).toBeNull();
    expect(edited.pay_timing).toBeNull();
    const update = queries.find((q) => q.text.startsWith("UPDATE jobs SET"));
    expect(update?.text).not.toContain("shift_start_time");
  });

  it("edit writes shift window and pay timing when supplied", async () => {
    const { pool, queries } = fakePool();
    await new PgJobsRepository(pool).editJob(JOB, EMPLOYER, {
      shift_start_time: "17:00", shift_end_time: "21:00", pay_timing: "daily"
    });
    const update = queries.find((q) => q.text.startsWith("UPDATE jobs SET"));
    expect(update?.text).toContain("shift_start_time = $2");
    expect(update?.text).toContain("pay_timing = $4");
    expect(update?.params).toEqual([JOB, "17:00", "21:00", "daily"]);
  });

  it("repository rejects contact details and half a shift window", async () => {
    const { pool } = fakePool();
    const repo = new PgJobsRepository(pool);
    await expect(repo.editJob(JOB, EMPLOYER, { title: "Call 9876543210" }))
      .rejects.toMatchObject({ status: 400, code: "CONTACT_DETAILS_NOT_ALLOWED" });
    await expect(repo.editJob(JOB, EMPLOYER, { shift_start_time: "17:00" }))
      .rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
  });

  it("repost rejects a legacy post carrying contact details", async () => {
    const queries: string[] = [];
    const run = async (text: string) => {
      queries.push(text);
      return { rows: [{
        employer_id: EMPLOYER, status: "closed", category: "shop_helper",
        title: "Helper wanted, call 9876543210", description: ""
      }] };
    };
    const pool = { query: run,
      connect: async () => ({ query: run, release: () => undefined }) };
    const repo = new PgJobsRepository(pool as unknown as DbPool);
    await expect(repo.repostJob(JOB, EMPLOYER))
      .rejects.toMatchObject({ status: 400, code: "CONTACT_DETAILS_NOT_ALLOWED" });
    expect(queries.some((q) => q.includes("INSERT INTO jobs"))).toBe(false);
  });

  it("guest payload carries shift window and pay timing, trimmed to HH:MM", async () => {
    const run = async () => ({ rows: [{
      id: JOB, title: "Evening shop helper", category: "shop_helper",
      description: "", pay_amount_paise: 40000, pay_period: "day",
      area: "Central", starts_at: null, ends_at: null,
      shift_start_time: "17:00:00", shift_end_time: "21:00:00",
      pay_timing: "daily", status: "open",
      created_at: new Date("2026-12-31T00:00:00.000Z"),
      employer_name: "Shop", applicant_count: 0, headcount: 1,
      distance_m: null
    }] });
    const pool = { query: run,
      connect: async () => ({ query: run, release: () => undefined }) };
    const page = await new PgJobsRepository(pool as unknown as DbPool)
      .listGuestJobs({ radiusM: 10000, limit: 20 });
    expect(page.jobs[0]).toMatchObject({
      shift_start_time: "17:00", shift_end_time: "21:00", pay_timing: "daily"
    });
  });
});
