import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { ApiError } from "../src/errors";
import {
  PgJobsRepository,
  decodeCursor,
  encodeCursor,
  escapeLike,
  type GuestJob,
  type GuestJobsQuery,
  type JobsRepository
} from "../src/modules/jobs/jobs.repository";

const config = { nodeEnv: "test" as const, port: 3000, corsOrigins: [] };
const JOB = "00000000-0000-4000-8000-000000000601";
const JOB2 = "00000000-0000-4000-8000-000000000602";
const JOB3 = "00000000-0000-4000-8000-000000000603";

const guestJob: GuestJob = {
  id: JOB, title: "Evening shop helper", category: "shop_helper",
  description: "Help at counter", pay_amount_paise: 40000, pay_period: "day",
  area: "Tadipatri", starts_at: null, ends_at: null,
  shift_start_time: "17:00", shift_end_time: "21:00", pay_timing: "daily",
  status: "open",
  distance_m: 500, created_at: "2026-12-31T00:00:00.000Z",
  employer_name: "Local shop", applicant_count: 2, headcount: 1
};

function capturingRepository() {
  const queries: GuestJobsQuery[] = [];
  const repository: JobsRepository = {
    async listGuestJobs(query) {
      queries.push(query);
      return { jobs: [guestJob], nextCursor: "next-page" };
    },
    async getGuestJob() { return guestJob; },
    async jobsMeta() {
      return { open_jobs: 1, employers: 1, areas: [], categories: [], area_categories: [], pay: null };
    }
  };
  return { repository, queries };
}

interface RecordedQuery { text: string; params?: unknown[] }

function fakePool(handler: (text: string, params?: unknown[]) => { rows: unknown[] }) {
  const queries: RecordedQuery[] = [];
  const run = async (text: string, params?: unknown[]) => {
    queries.push({ text, params });
    return handler(text, params);
  };
  const client = { query: run, release: () => undefined };
  const pool = { query: run, connect: async () => client } as unknown as DbPool;
  return { pool, queries };
}

function row(id: string, createdAt: string, distance: number | null = null) {
  return {
    id, title: "Job", category: "shop_helper", description: "",
    pay_amount_paise: 40000, pay_period: "day", area: "Tadipatri",
    starts_at: null, ends_at: null, status: "open",
    created_at: new Date(createdAt), employer_name: "Shop",
    applicant_count: 0, headcount: 1, distance_m: distance
  };
}

describe("GET /jobs filters", () => {
  it("passes category, area, pay and distance filters to the repository", async () => {
    const { repository, queries } = capturingRepository();
    const res = await request(createApp(config, repository)).get(
      "/api/v1/jobs?category=Shop%20helper&area=tadipatri&q=helper" +
      "&pay_period=day&min_pay_paise=30000&max_pay_paise=50000" +
      "&lat=14.91&lng=78.01&radius_m=5000&limit=10&cursor=abc"
    );
    expect(res.status).toBe(200);
    expect(res.body.next_cursor).toBe("next-page");
    expect(queries[0]).toEqual({
      lat: 14.91, lng: 78.01, radiusM: 5000,
      category: "Shop helper", area: "tadipatri", q: "helper",
      payPeriod: "day", minPayPaise: 30000, maxPayPaise: 50000,
      limit: 10, cursor: "abc"
    });
  });

  it("ignores the internal rewrite __path parameter", async () => {
    const { repository, queries } = capturingRepository();
    const res = await request(createApp(config, repository)).get(
      "/api/v1/jobs?__path=jobs&limit=5&cursor=abc"
    );
    expect(res.status).toBe(200);
    expect(queries[0].limit).toBe(5);
    expect(queries[0].cursor).toBe("abc");
  });

  it("defaults limit and radius and leaves filters unset", async () => {
    const { repository, queries } = capturingRepository();
    const res = await request(createApp(config, repository)).get("/api/v1/jobs");
    expect(res.status).toBe(200);
    expect(queries[0].limit).toBe(20);
    expect(queries[0].radiusM).toBe(10000);
    expect(queries[0].area).toBeUndefined();
    expect(queries[0].payPeriod).toBeUndefined();
    expect(queries[0].minPayPaise).toBeUndefined();
    expect(queries[0].maxPayPaise).toBeUndefined();
  });

  it("accepts equal pay bounds and the page size cap", async () => {
    const { repository } = capturingRepository();
    const app = createApp(config, repository);
    expect((await request(app).get(
      "/api/v1/jobs?min_pay_paise=40000&max_pay_paise=40000&limit=50"
    )).status).toBe(200);
  });

  it("rejects unknown, malformed and out-of-range parameters", async () => {
    const { repository } = capturingRepository();
    const app = createApp(config, repository);
    const bad = [
      "/api/v1/jobs?sort=pay",
      "/api/v1/jobs?pay_period=weekly",
      "/api/v1/jobs?min_pay_paise=50000&max_pay_paise=30000",
      "/api/v1/jobs?min_pay_paise=-1",
      "/api/v1/jobs?max_pay_paise=100000001",
      "/api/v1/jobs?min_pay_paise=1.5",
      "/api/v1/jobs?min_pay_paise=abc",
      "/api/v1/jobs?min_pay_paise=",
      "/api/v1/jobs?limit=0",
      "/api/v1/jobs?limit=51",
      "/api/v1/jobs?limit=1&limit=2",
      "/api/v1/jobs?lat=&lng=78.01",
      "/api/v1/jobs?lat=14.91",
      "/api/v1/jobs?area=",
      `/api/v1/jobs?area=${"a".repeat(81)}`,
      "/api/v1/jobs?category=",
      "/api/v1/jobs?radius_m=999&lat=14.91&lng=78.01",
      "/api/v1/jobs?cursor="
    ];
    for (const path of bad) {
      const res = await request(app).get(path);
      expect({ path, status: res.status }).toEqual({ path, status: 400 });
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });
});

describe("guest job filter queries", () => {
  it("builds parameterised category, area, pay period and pay range filters", async () => {
    const { pool, queries } = fakePool(() => ({ rows: [] }));
    await new PgJobsRepository(pool).listGuestJobs({
      radiusM: 10000, limit: 20, category: "Shop helper", area: "Tadipatri",
      payPeriod: "day", minPayPaise: 30000, maxPayPaise: 50000
    });
    const { text, params } = queries[0];
    expect(text).toContain("= ANY($1::text[])");
    expect(text).toContain("j.area ILIKE $2");
    expect(text).toContain("j.pay_period = $3");
    expect(text).toContain("j.pay_amount_paise >= $4");
    expect(text).toContain("j.pay_amount_paise <= $5");
    // Category filter matches the canonical slug plus legacy label
    // aliases still stored on older rows; area is a case-insensitive
    // substring match.
    expect(params?.[0]).toEqual(
      expect.arrayContaining(["shop_helper", "retail", "office_help"]));
    expect(params?.slice(1)).toEqual(["%Tadipatri%", "day", 30000, 50000, 21]);
    expect(text).not.toContain("phone");
  });

  it("escapes LIKE wildcards in area and search text", async () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
    const { pool, queries } = fakePool(() => ({ rows: [] }));
    await new PgJobsRepository(pool).listGuestJobs({
      radiusM: 10000, limit: 20, area: "%", q: "_"
    });
    expect(queries[0].params).toEqual(["%\\%%", "%\\_%", 21]);
    expect(queries[0].text).toContain("ESCAPE '\\'");
  });

  it("rejects an inverted pay range at the repository too", async () => {
    const { pool } = fakePool(() => ({ rows: [] }));
    await expect(new PgJobsRepository(pool).listGuestJobs({
      radiusM: 10000, limit: 20, minPayPaise: 50000, maxPayPaise: 30000
    })).rejects.toThrow(ApiError);
  });

  it("distance filter stays on the snapped grid with a banded distance", async () => {
    const { pool, queries } = fakePool(() => ({ rows: [] }));
    await new PgJobsRepository(pool).listGuestJobs({
      lat: 14.91004, lng: 78.01302, radiusM: 5000, limit: 20, area: "Tadipatri"
    });
    const sql = queries[0].text;
    expect(sql).toContain("ST_DWithin(ST_SnapToGrid(j.location::geometry, 0.005)::geography");
    expect(sql).not.toContain("ST_DWithin(j.location");
    expect(sql).not.toContain("ST_Distance(j.location");
  });
});

describe("guest job cursor paging", () => {
  it("pages newest-first and returns next_cursor only when more remain", async () => {
    const rows = [
      row(JOB, "2026-12-31T03:00:00.000Z"),
      row(JOB2, "2026-12-31T02:00:00.000Z"),
      row(JOB3, "2026-12-31T01:00:00.000Z")
    ];
    const { pool, queries } = fakePool(() => ({ rows }));
    const repo = new PgJobsRepository(pool);
    const page = await repo.listGuestJobs({ radiusM: 10000, limit: 2 });
    expect(page.jobs.map((j) => j.id)).toEqual([JOB, JOB2]);
    expect(page.nextCursor).not.toBeNull();
    expect(decodeCursor(page.nextCursor as string)).toEqual({
      d: null, c: "2026-12-31T02:00:00.000Z", id: JOB2
    });

    await repo.listGuestJobs({ radiusM: 10000, limit: 2, cursor: page.nextCursor as string });
    expect(queries[1].text).toContain("(created_at, id) < ($1::timestamptz, $2::uuid)");
    expect(queries[1].params).toEqual(["2026-12-31T02:00:00.000Z", JOB2, 3]);

    const last = fakePool(() => ({ rows: rows.slice(0, 2) }));
    const end = await new PgJobsRepository(last.pool)
      .listGuestJobs({ radiusM: 10000, limit: 2 });
    expect(end.nextCursor).toBeNull();
  });

  it("pages by banded distance when searching nearby", async () => {
    const rows = [
      row(JOB, "2026-12-31T03:00:00.000Z", 500),
      row(JOB2, "2026-12-31T02:00:00.000Z", 1500)
    ];
    const { pool, queries } = fakePool(() => ({ rows }));
    const repo = new PgJobsRepository(pool);
    const page = await repo.listGuestJobs({
      lat: 14.91, lng: 78.01, radiusM: 5000, limit: 1
    });
    expect(decodeCursor(page.nextCursor as string).d).toBe(500);
    await repo.listGuestJobs({
      lat: 14.91, lng: 78.01, radiusM: 5000, limit: 1,
      cursor: page.nextCursor as string
    });
    expect(queries[1].text).toContain("(distance_m, id) > (");
    expect(queries[1].text).toContain("ORDER BY distance_m ASC, id ASC");
  });

  it("rejects cursors minted for the other ordering and malformed cursors", async () => {
    const { pool } = fakePool(() => ({ rows: [] }));
    const repo = new PgJobsRepository(pool);
    const distanceCursor = encodeCursor({
      d: 500, c: "2026-12-31T00:00:00.000Z", id: JOB
    });
    const plainCursor = encodeCursor({
      d: null, c: "2026-12-31T00:00:00.000Z", id: JOB
    });
    await expect(repo.listGuestJobs({
      radiusM: 10000, limit: 20, cursor: distanceCursor
    })).rejects.toThrow(ApiError);
    await expect(repo.listGuestJobs({
      lat: 14.91, lng: 78.01, radiusM: 5000, limit: 20, cursor: plainCursor
    })).rejects.toThrow(ApiError);
    await expect(repo.listGuestJobs({
      radiusM: 10000, limit: 20, cursor: "not-a-cursor"
    })).rejects.toThrow(ApiError);
    expect(() => decodeCursor(encodeCursor({
      d: null, c: "not-a-date", id: JOB
    }))).toThrow(ApiError);
    expect(() => decodeCursor(encodeCursor({
      d: null, c: "2026-12-31T00:00:00.000Z", id: "not-a-uuid"
    }))).toThrow(ApiError);
  });
});

describe("guest payload allow-list with filters", () => {
  it("filtered results never carry phone, exact coordinates or employer id", async () => {
    const { pool } = fakePool(() => ({
      rows: [{
        ...row(JOB, "2026-12-31T00:00:00.000Z", 1234),
        phone_e164: "+910000000009",
        employer_id: JOB2,
        lat: 14.91004, lng: 78.01302,
        location: "POINT(78.01302 14.91004)"
      }]
    }));
    const page = await new PgJobsRepository(pool).listGuestJobs({
      lat: 14.91, lng: 78.01, radiusM: 5000, limit: 20,
      category: "shop_helper", area: "Tadipatri", payPeriod: "day",
      minPayPaise: 30000, maxPayPaise: 50000
    });
    expect(Object.keys(page.jobs[0]).sort()).toEqual([
      "applicant_count", "area", "category", "created_at", "description",
      "distance_m", "employer_name", "ends_at", "headcount", "id",
      "pay_amount_paise", "pay_period", "pay_timing", "shift_end_time",
      "shift_start_time", "starts_at", "status", "title"
    ]);
    expect(JSON.stringify(page.jobs[0])).not.toContain("+910000000009");
    expect(page.jobs[0].distance_m).toBe(1000);
  });
});
