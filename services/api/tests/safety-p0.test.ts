import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { ApiError } from "../src/errors";
import {
  PgApplicationsRepository,
  UNVERIFIED_EMPLOYER_DAILY_OFFER_CAP,
  canEmployerTransition,
  canWorkerRespondToOffer,
  type ApplicationStatus
} from "../src/modules/applications/applications.repository";
import { signAccessToken } from "../src/modules/auth/tokens";
import {
  PgJobsRepository,
  approximateDistance,
  decodeCursor,
  encodeCursor,
  snapCoordinate
} from "../src/modules/jobs/jobs.repository";

const WORKER = "00000000-0000-4000-8000-000000000501";
const EMPLOYER = "00000000-0000-4000-8000-000000000502";
const OUTSIDER = "00000000-0000-4000-8000-000000000503";
const JOB = "00000000-0000-4000-8000-000000000504";
const APPLICATION = "00000000-0000-4000-8000-000000000505";
const WORKER_PHONE = "+910000000001";
const EMPLOYER_PHONE = "+910000000002";

interface RecordedQuery { text: string; params?: unknown[] }

function fakePool(handler: (text: string, params?: unknown[]) => { rows: unknown[] }) {
  const queries: RecordedQuery[] = [];
  const run = async (text: string, params?: unknown[]) => {
    queries.push({ text, params });
    return handler(text, params);
  };
  const client = { query: run, release: () => undefined };
  const pool = {
    query: run,
    connect: async () => client
  } as unknown as DbPool;
  return { pool, queries };
}

function applicationPool(options: {
  status: ApplicationStatus;
  jobStatus?: string;
  headcount?: number;
  hiredCounts?: number[];
  offerCount?: number;
  employerVerified?: boolean;
}) {
  const hiredCounts = [...(options.hiredCounts ?? [0])];
  return fakePool((text, params) => {
    if (text.includes("SELECT a.job_id, a.worker_id, a.status AS application_status")) {
      return { rows: [{
        job_id: JOB, worker_id: WORKER, job_title: "Helper",
        application_status: options.status, employer_id: EMPLOYER,
        job_status: options.jobStatus ?? "open", headcount: options.headcount ?? 1
      }] };
    }
    if (text.includes("SELECT a.job_id, a.worker_id")) {
      return { rows: [{
        job_id: JOB, worker_id: WORKER, employer_id: EMPLOYER, job_title: "Helper",
        application_status: options.status,
        job_status: options.jobStatus ?? "open", headcount: options.headcount ?? 1
      }] };
    }
    if (text.includes("count(*)::integer AS count FROM applications")) {
      return { rows: [{ count: hiredCounts.length > 1 ? hiredCounts.shift() : hiredCounts[0] }] };
    }
    if (text.includes("employer_verified_at FROM users")) {
      return { rows: [{ employer_verified_at: options.employerVerified ? new Date() : null }] };
    }
    if (text.includes("count(*)::integer AS count FROM application_events")) {
      return { rows: [{ count: options.offerCount ?? 0 }] };
    }
    if (text.includes("UPDATE applications")) {
      return { rows: [{
        id: APPLICATION, job_id: JOB, status: params?.[1],
        created_at: new Date("2026-12-29T00:00:00.000Z")
      }] };
    }
    return { rows: [] };
  });
}

function contactPool(status: ApplicationStatus) {
  return fakePool((text) => {
    if (text.includes("SELECT a.worker_id, a.status")) {
      return { rows: [{
        worker_id: WORKER, status, employer_id: EMPLOYER,
        area: "Tadipatri", lat: 14.91, lng: 78.013,
        employer_phone: EMPLOYER_PHONE, worker_phone: WORKER_PHONE
      }] };
    }
    return { rows: [] };
  });
}

describe("offer/accept transitions", () => {
  it("employer can shortlist, offer and reject, but never hire directly", () => {
    expect(canEmployerTransition("applied", "shortlisted")).toBe(true);
    expect(canEmployerTransition("applied", "offered")).toBe(false);
    expect(canEmployerTransition("shortlisted", "offered")).toBe(true);
    expect(canEmployerTransition("offered", "offered")).toBe(false);
    expect(canEmployerTransition("offered", "rejected")).toBe(true);
    for (const from of ["hired", "rejected", "withdrawn", "declined"] as const) {
      expect(canEmployerTransition(from, "shortlisted")).toBe(false);
      expect(canEmployerTransition(from, "offered")).toBe(false);
      expect(canEmployerTransition(from, "rejected")).toBe(false);
    }
  });

  it("only an outstanding offer can be answered", () => {
    expect(canWorkerRespondToOffer("offered")).toBe(true);
    for (const from of ["applied", "shortlisted", "hired", "declined"] as const) {
      expect(canWorkerRespondToOffer(from)).toBe(false);
    }
  });

  it("offering before shortlisting is rejected", async () => {
    const { pool } = applicationPool({ status: "applied" });
    const repo = new PgApplicationsRepository(pool);
    await expect(repo.updateForEmployer(APPLICATION, EMPLOYER, "offered"))
      .rejects.toMatchObject({ status: 409, code: "INVALID_APPLICATION_TRANSITION" });
  });

  it("shortlisted -> offered succeeds and logs the offer", async () => {
    const { pool, queries } = applicationPool({ status: "shortlisted" });
    const repo = new PgApplicationsRepository(pool);
    const result = await repo.updateForEmployer(APPLICATION, EMPLOYER, "offered");
    expect(result.status).toBe("offered");
    const events = queries.filter((q) => q.text.includes("INSERT INTO application_events"));
    expect(events).toHaveLength(1);
    expect(events[0].text).toContain("'offered'");
  });

  it("unverified employers are capped on offers per day", async () => {
    const { pool } = applicationPool({
      status: "shortlisted",
      offerCount: UNVERIFIED_EMPLOYER_DAILY_OFFER_CAP
    });
    const repo = new PgApplicationsRepository(pool);
    await expect(repo.updateForEmployer(APPLICATION, EMPLOYER, "offered"))
      .rejects.toMatchObject({ status: 429, code: "OFFER_LIMIT_REACHED" });
  });

  it("verified employers are not offer-capped", async () => {
    const { pool, queries } = applicationPool({
      status: "shortlisted",
      offerCount: UNVERIFIED_EMPLOYER_DAILY_OFFER_CAP + 50,
      employerVerified: true
    });
    const repo = new PgApplicationsRepository(pool);
    await expect(repo.updateForEmployer(APPLICATION, EMPLOYER, "offered"))
      .resolves.toMatchObject({ status: "offered" });
    expect(queries.some((q) => q.text.includes("FROM application_events"))).toBe(false);
  });

  it("accepting an offer hires the worker and logs acceptance", async () => {
    const { pool, queries } = applicationPool({ status: "offered", hiredCounts: [0, 1] });
    const repo = new PgApplicationsRepository(pool);
    const result = await repo.respondToOffer(APPLICATION, WORKER, true);
    expect(result.status).toBe("hired");
    expect(queries.some((q) => q.params?.includes("offer_accepted"))).toBe(true);
    // Headcount reached: the job is marked filled.
    expect(queries.some((q) => q.text.includes("SET status = 'filled'"))).toBe(true);
  });

  it("declining an offer ends the application without hiring", async () => {
    const { pool, queries } = applicationPool({ status: "offered" });
    const repo = new PgApplicationsRepository(pool);
    const result = await repo.respondToOffer(APPLICATION, WORKER, false);
    expect(result.status).toBe("declined");
    expect(queries.some((q) => q.params?.includes("offer_declined"))).toBe(true);
  });

  it("invalid offer responses are rejected", async () => {
    for (const status of ["applied", "shortlisted", "hired", "declined"] as const) {
      const { pool } = applicationPool({ status });
      const repo = new PgApplicationsRepository(pool);
      await expect(repo.respondToOffer(APPLICATION, WORKER, true))
        .rejects.toMatchObject({ status: 409, code: "INVALID_APPLICATION_TRANSITION" });
    }
    const { pool } = applicationPool({ status: "offered" });
    const repo = new PgApplicationsRepository(pool);
    await expect(repo.respondToOffer(APPLICATION, OUTSIDER, true))
      .rejects.toMatchObject({ status: 403, code: "APPLICATION_NOT_OWNED" });
  });
});

describe("contact reveal", () => {
  it("no phone is exposed before the worker accepts the offer", async () => {
    for (const status of ["applied", "shortlisted", "offered", "declined", "rejected"] as const) {
      for (const viewer of [WORKER, EMPLOYER]) {
        const { pool, queries } = contactPool(status);
        const repo = new PgApplicationsRepository(pool);
        const error = await repo.getHiredContact(APPLICATION, viewer)
          .then(() => null, (e: unknown) => e as ApiError);
        expect(error).toMatchObject({ status: 409, code: "CONTACT_NOT_AVAILABLE" });
        expect(error?.message).not.toContain(WORKER_PHONE);
        expect(error?.message).not.toContain(EMPLOYER_PHONE);
        // Nothing was revealed, so nothing is logged as revealed.
        expect(queries.some((q) => q.text.includes("contact_revealed"))).toBe(false);
      }
    }
  });

  it("after acceptance both sides see the other party's phone, logged", async () => {
    const workerView = contactPool("hired");
    const workerContact = await new PgApplicationsRepository(workerView.pool)
      .getHiredContact(APPLICATION, WORKER);
    expect(workerContact.contact_phone).toBe(EMPLOYER_PHONE);
    expect(workerView.queries.some((q) =>
      q.text.includes("contact_revealed") && q.params?.includes(WORKER))).toBe(true);

    const employerView = contactPool("hired");
    const employerContact = await new PgApplicationsRepository(employerView.pool)
      .getHiredContact(APPLICATION, EMPLOYER);
    expect(employerContact.contact_phone).toBe(WORKER_PHONE);
    expect(employerView.queries.some((q) =>
      q.text.includes("contact_revealed") && q.params?.includes(EMPLOYER))).toBe(true);
  });

  it("outsiders never see contact details", async () => {
    const { pool, queries } = contactPool("hired");
    const repo = new PgApplicationsRepository(pool);
    await expect(repo.getHiredContact(APPLICATION, OUTSIDER))
      .rejects.toMatchObject({ status: 403, code: "CONTACT_FORBIDDEN" });
    expect(queries.some((q) => q.text.includes("contact_revealed"))).toBe(false);
  });
});

describe("legacy API removal", () => {
  const config = { nodeEnv: "test" as const, port: 3000, corsOrigins: [] };

  it("legacy routes return 404 while v1 routes still exist", async () => {
    const app = createApp(config);
    for (const legacy of ["/api/applied", "/api/jobs/public", "/api/me", "/api/jobs"]) {
      const res = await request(app).get(legacy);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }
    expect((await request(app).post("/api/otp/send").send({})).status).toBe(404);
    expect((await request(app).post("/api/otp/verify").send({})).status).toBe(404);
    // The v2 API is still mounted under /api/v1.
    expect((await request(app).get("/api/v1/health")).status).toBe(503);
    expect((await request(app).get("/api/v1/jobs")).status).toBe(503);
  });

  it("legacy files and rewrites are gone, v1 routing kept", () => {
    const repoRoot = path.join(__dirname, "..", "..", "..");
    for (const gone of [
      "services/api/server.js", "services/api/whatsapp.js", "services/api/otp.js",
      "api/index.js", "apps/mobile/lib/data/job_repository.dart",
      "apps/mobile/lib/screens/login_screen.dart",
      "apps/mobile/lib/services/api_client.dart"
    ]) {
      expect(existsSync(path.join(repoRoot, gone))).toBe(false);
    }
    // shell.dart is still used by the onboarding gate and stays.
    expect(existsSync(path.join(repoRoot, "apps/mobile/lib/screens/shell.dart"))).toBe(true);

    const vercel = JSON.parse(readFileSync(path.join(repoRoot, "vercel.json"), "utf8"));
    expect(Object.keys(vercel.functions)).toEqual(["api/v2.ts"]);
    const sources = vercel.rewrites.map((r: { source: string }) => r.source);
    expect(sources).toContain("/api/v1/(.*)");
    const legacyRewrite = vercel.rewrites.find(
      (r: { source: string }) => r.source === "/api/(.*)");
    expect(legacyRewrite.destination).toBe("/api/v2");
    expect(JSON.stringify(vercel)).not.toContain("index.js");

    const rootPackage = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    expect(rootPackage.dependencies).toBeUndefined();
    const apiPackage = JSON.parse(
      readFileSync(path.join(repoRoot, "services/api/package.json"), "utf8"));
    expect(apiPackage.dependencies["better-sqlite3"]).toBeUndefined();
  });

  it("direct hire via the status endpoint is no longer accepted", async () => {
    const secret = "safety-p0-route-test-secret-at-least-32-chars";
    const app = createApp({ ...config, jwtSecret: secret });
    const employerToken = signAccessToken(
      { id: EMPLOYER, role: "employer", displayName: null, area: null }, secret);
    const workerToken = signAccessToken(
      { id: WORKER, role: "worker", displayName: null, area: null }, secret);

    const directHire = await request(app)
      .patch(`/api/v1/applications/${APPLICATION}/status`)
      .set("Authorization", `Bearer ${employerToken}`)
      .send({ status: "hired" });
    expect(directHire.status).toBe(400);

    // Offer response routes exist and are worker-only.
    const employerAccept = await request(app)
      .post(`/api/v1/applications/${APPLICATION}/offer/accept`)
      .set("Authorization", `Bearer ${employerToken}`);
    expect(employerAccept.status).toBe(403);
    const workerAccept = await request(app)
      .post(`/api/v1/applications/${APPLICATION}/offer/accept`)
      .set("Authorization", `Bearer ${workerToken}`);
    expect(workerAccept.status).toBe(503); // route exists; no repository in this app
    const workerDecline = await request(app)
      .post(`/api/v1/applications/${APPLICATION}/offer/decline`)
      .set("Authorization", `Bearer ${workerToken}`);
    expect(workerDecline.status).toBe(503);
  });
});

describe("location privacy", () => {
  it("search snaps both points to the ~300 m grid and rounds distance in SQL", async () => {
    const { pool, queries } = fakePool(() => ({ rows: [] }));
    const repo = new PgJobsRepository(pool);
    await repo.listGuestJobs({ lat: 14.91004, lng: 78.01302, radiusM: 5000, limit: 20 });
    const sql = queries[0].text;
    expect((sql.match(/ST_SnapToGrid/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(sql).toContain("ST_SnapToGrid(j.location::geometry, 0.005)");
    expect(sql).toContain("round(ST_Distance(");
    expect(sql).not.toContain("ST_Distance(j.location");
    expect(sql).not.toContain("ST_DWithin(j.location");
  });

  it("pagination cursor carries only the rounded snapped distance", async () => {
    const row = (id: string, distance: number) => ({
      id, title: "Job", category: "retail", description: "", pay_amount_paise: 10000,
      pay_period: "day", area: "Tadipatri", starts_at: null, ends_at: null,
      status: "open", created_at: new Date("2026-12-29T00:00:00.000Z"),
      employer_name: null, applicant_count: 0, headcount: 1, distance_m: distance
    });
    const { pool } = fakePool(() => ({
      rows: [row(JOB, 1234.5678), row(APPLICATION, 2000)]
    }));
    const repo = new PgJobsRepository(pool);
    const page = await repo.listGuestJobs({ lat: 14.91, lng: 78.013, radiusM: 5000, limit: 1 });
    expect(page.jobs[0].distance_m).toBe(1000);
    expect(page.nextCursor).not.toBeNull();
    const cursor = decodeCursor(page.nextCursor as string);
    expect(cursor.d).toBe(1000);
    expect((cursor.d as number) % 500).toBe(0);
  });

  it("cursors with unrounded distances are rejected", () => {
    const exact = encodeCursor({ d: 1234.5678, c: "2026-12-29T00:00:00.000Z", id: JOB });
    expect(() => decodeCursor(exact)).toThrow(ApiError);
    const rounded = encodeCursor({ d: 1000, c: "2026-12-29T00:00:00.000Z", id: JOB });
    expect(decodeCursor(rounded).d).toBe(1000);
  });

  it("snapCoordinate lands on the ~550 m grid", () => {
    for (const value of [14.91004, 78.01302, 14.9, 78.0]) {
      const snapped = snapCoordinate(value);
      expect(Math.abs(snapped - value)).toBeLessThanOrEqual(0.0025 + 1e-9);
      expect(Math.abs(snapped / 0.005 - Math.round(snapped / 0.005))).toBeLessThan(1e-9);
    }
    expect(approximateDistance(49)).toBe(500);
    expect(approximateDistance(1234.5)).toBe(1000);
    expect(approximateDistance(1300)).toBe(1500);
  });
});

describe("guest payload allow-list", () => {
  it("guest jobs never carry phone, exact coordinates or employer id", async () => {
    const { pool } = fakePool(() => ({
      rows: [{
        id: JOB, title: "Job", category: "shop_helper", description: "",
        pay_amount_paise: 10000, pay_period: "day", area: "Tadipatri",
        starts_at: null, ends_at: null, status: "open",
        created_at: new Date("2026-12-29T00:00:00.000Z"),
        employer_name: "Shop", applicant_count: 0, headcount: 1,
        distance_m: 1234,
        // Fields that must never leak even if a query row carried them:
        phone_e164: EMPLOYER_PHONE, employer_id: EMPLOYER,
        lat: 14.91004, lng: 78.01302, location: "POINT(78.01302 14.91004)"
      }]
    }));
    const page = await new PgJobsRepository(pool)
      .listGuestJobs({ lat: 14.91, lng: 78.013, radiusM: 5000, limit: 20 });
    const keys = Object.keys(page.jobs[0]).sort();
    expect(keys).toEqual([
      "applicant_count", "area", "category", "created_at", "description",
      "distance_m", "employer_name", "ends_at", "headcount", "id",
      "pay_amount_paise", "pay_period", "pay_timing", "shift_end_time",
      "shift_start_time", "starts_at", "status", "title"
    ]);
    expect(JSON.stringify(page.jobs[0])).not.toContain(EMPLOYER_PHONE);
    expect(page.jobs[0].distance_m).toBe(1000);
  });
});
