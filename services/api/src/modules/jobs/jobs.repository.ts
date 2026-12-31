import type { DbPool } from "../../db";
import { ApiError } from "../../errors";
import { categoryMatchKeys, normalizeCategory } from "./categories";
import { assertNoContactDetails } from "./contact-filter";

export const PAY_TIMINGS = [
  "end_of_shift", "daily", "weekly", "monthly", "on_completion"
] as const;
export type PayTiming = (typeof PAY_TIMINGS)[number];

export interface GuestJob {
  id: string;
  title: string;
  category: string;
  description: string;
  pay_amount_paise: number;
  pay_period: string;
  area: string;
  starts_at: string | null;
  ends_at: string | null;
  // Daily shift window as local wall-clock "HH:MM"; null on posts
  // created before job post v2. An end at or before the start (other
  // than equal, which is rejected) means the shift ends next day.
  shift_start_time: string | null;
  shift_end_time: string | null;
  pay_timing: PayTiming | null;
  status: string;
  distance_m: number | null;
  created_at: string;
  employer_name: string | null;
  applicant_count: number;
  headcount: number;
}

export interface JobsMeta {
  open_jobs: number;
  employers: number;
  areas: Array<{ area: string; count: number }>;
  categories: Array<{ category: string; count: number }>;
  area_categories: Array<{ area: string; category: string; count: number }>;
  // Real day/shift pay only; null when no such listings exist.
  pay: { median_day_paise: number; min_day_paise: number; max_day_paise: number; sample: number } | null;
}

export interface GuestJobsQuery {
  lat?: number;
  lng?: number;
  radiusM: number;
  category?: string;
  area?: string;
  q?: string;
  payPeriod?: "hour" | "day" | "shift" | "month";
  minPayPaise?: number;
  maxPayPaise?: number;
  limit: number;
  cursor?: string;
}

export interface JobsRepository {
  listGuestJobs(query: GuestJobsQuery): Promise<{ jobs: GuestJob[]; nextCursor: string | null }>;
  getGuestJob(id: string): Promise<GuestJob | null>;
  jobsMeta(): Promise<JobsMeta>;
}

export interface CreateJobInput {
  title: string;
  category: string;
  description: string;
  pay_amount_paise: number;
  pay_period: "hour" | "day" | "shift" | "month";
  area: string;
  lat: number;
  lng: number;
  starts_at?: string;
  ends_at?: string;
  shift_start_time: string;
  shift_end_time: string;
  pay_timing: PayTiming;
  headcount: number;
}

export interface CreatedJob {
  id: string;
  title: string;
  category: string;
  description: string;
  pay_amount_paise: number;
  pay_period: string;
  area: string;
  starts_at: string | null;
  ends_at: string | null;
  shift_start_time: string | null;
  shift_end_time: string | null;
  pay_timing: PayTiming | null;
  headcount: number;
  status: "open";
  created_at: string;
}

export interface EmployerJob extends Omit<CreatedJob, "status"> {
  status: string;
  applicant_count: number;
}

export type EditJobInput = Partial<Omit<CreateJobInput, "lat" | "lng">> & {
  lat?: number;
  lng?: number;
};

export interface EmployerJobsRepository {
  createJob(employerId: string, input: CreateJobInput): Promise<CreatedJob>;
  listForEmployer(employerId: string): Promise<EmployerJob[]>;
  closeJob(jobId: string, employerId: string): Promise<EmployerJob>;
  editJob(jobId: string, employerId: string, input: EditJobInput): Promise<EmployerJob>;
  repostJob(jobId: string, employerId: string): Promise<EmployerJob>;
}

interface Cursor { d: number | null; c: string; id: string }

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

/** Escape LIKE/ILIKE wildcards so filter text matches literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function decodeCursor(raw: string): Cursor {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Cursor;
    if (typeof parsed.id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parsed.id) ||
        typeof parsed.c !== "string" || !Number.isFinite(Date.parse(parsed.c))) {
      throw new Error("bad cursor");
    }
    // Cursors only ever carry the rounded, snapped distance. Anything
    // more precise (including cursors minted before snapping) is
    // rejected so exact distances cannot ride along in pagination.
    if (parsed.d !== null &&
        (typeof parsed.d !== "number" || !Number.isFinite(parsed.d) ||
         parsed.d < 0 || parsed.d % 500 !== 0)) {
      throw new Error("bad cursor");
    }
    return parsed;
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid cursor");
  }
}

/**
 * Grid size for location snapping, in degrees: 0.005 degrees is about
 * 550 m. Both the job point and the searcher's point are snapped to
 * this fixed grid before any distance or radius check, and the public
 * distance is a 500 m band, so probing search from many positions can
 * only ever locate a job to a ~550 m cell — never the exact address,
 * which is revealed only after an accepted offer. Random jitter is
 * deliberately not used: repeated probes would average it out.
 */
export const LOCATION_SNAP_GRID_DEGREES = 0.005;

/** Snap one coordinate to the match grid (mirrors ST_SnapToGrid). */
export function snapCoordinate(value: number): number {
  return Math.round(value / LOCATION_SNAP_GRID_DEGREES) * LOCATION_SNAP_GRID_DEGREES;
}

/** Guest-facing distance is a 500 m band, never an exact distance. */
export function approximateDistance(distanceM: number | null): number | null {
  if (distanceM === null) return null;
  return Math.max(500, Math.round(distanceM / 500) * 500);
}

// Postgres TIME comes back as "HH:MM:SS"; the API speaks "HH:MM".
export function toShiftTime(value: unknown): string | null {
  return value ? String(value).slice(0, 5) : null;
}

export function toPayTiming(value: unknown): PayTiming | null {
  return value ? (String(value) as PayTiming) : null;
}

function toEmployerJob(row: Record<string, unknown>): EmployerJob {
  return {
    id: String(row.id),
    title: String(row.title),
    category: normalizeCategory(String(row.category)),
    description: String(row.description),
    pay_amount_paise: Number(row.pay_amount_paise),
    pay_period: String(row.pay_period),
    area: String(row.area),
    starts_at: row.starts_at ? new Date(row.starts_at as string).toISOString() : null,
    ends_at: row.ends_at ? new Date(row.ends_at as string).toISOString() : null,
    shift_start_time: toShiftTime(row.shift_start_time),
    shift_end_time: toShiftTime(row.shift_end_time),
    pay_timing: toPayTiming(row.pay_timing),
    headcount: Number(row.headcount),
    status: String(row.status),
    created_at: new Date(row.created_at as string).toISOString(),
    applicant_count: Number(row.applicant_count)
  };
}


function toGuestJob(row: Record<string, unknown>): GuestJob {
  return {
    id: String(row.id), title: String(row.title), category: normalizeCategory(String(row.category)),
    description: String(row.description), pay_amount_paise: Number(row.pay_amount_paise),
    pay_period: String(row.pay_period), area: String(row.area),
    starts_at: row.starts_at ? new Date(row.starts_at as string).toISOString() : null,
    ends_at: row.ends_at ? new Date(row.ends_at as string).toISOString() : null,
    shift_start_time: toShiftTime(row.shift_start_time),
    shift_end_time: toShiftTime(row.shift_end_time),
    pay_timing: toPayTiming(row.pay_timing),
    status: String(row.status),
    distance_m: approximateDistance(row.distance_m === null || row.distance_m === undefined ? null : Number(row.distance_m)),
    created_at: new Date(row.created_at as string).toISOString(),
    employer_name: row.employer_name ? String(row.employer_name) : null,
    applicant_count: Number(row.applicant_count ?? 0), headcount: Number(row.headcount ?? 1)
  };
}

// Legacy rows may hold a display label instead of the slug; merge
// those counts into the canonical category so meta/sitemap pages do
// not split one category into two.
function mergeCategoryCounts(
  rows: Array<Record<string, unknown>>
): Array<{ category: string; count: number }> {
  const byCategory = new Map<string, number>();
  for (const r of rows) {
    const category = normalizeCategory(String(r.category));
    byCategory.set(category, (byCategory.get(category) ?? 0) + Number(r.count));
  }
  return [...byCategory.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}

function mergeAreaCategoryCounts(
  rows: Array<Record<string, unknown>>
): Array<{ area: string; category: string; count: number }> {
  const byKey = new Map<string, { area: string; category: string; count: number }>();
  for (const r of rows) {
    const area = String(r.area);
    const category = normalizeCategory(String(r.category));
    const key = `${area}\u0000${category}`;
    const existing = byKey.get(key);
    if (existing) existing.count += Number(r.count);
    else byKey.set(key, { area, category, count: Number(r.count) });
  }
  return [...byKey.values()].sort((a, b) =>
    b.count - a.count || a.area.localeCompare(b.area) ||
    a.category.localeCompare(b.category));
}

export class PgJobsRepository implements JobsRepository, EmployerJobsRepository {
  constructor(private pool: DbPool) {}

  async createJob(employerId: string, input: CreateJobInput): Promise<CreatedJob> {
    assertNoContactDetails(input.title, input.description);
    const result = await this.pool.query(
      `INSERT INTO jobs (
         employer_id, title, category, description, pay_amount_paise, pay_period,
         area, location, starts_at, ends_at, shift_start_time, shift_end_time,
         pay_timing, headcount, status
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         ST_SetSRID(ST_MakePoint($8, $9), 4326)::geography,
         $10, $11, $12, $13, $14, $15, 'open'
       )
       RETURNING id, title, category, description, pay_amount_paise, pay_period,
                 area, starts_at, ends_at, shift_start_time, shift_end_time,
                 pay_timing, headcount, status, created_at`,
      [
        employerId, input.title, normalizeCategory(input.category), input.description, input.pay_amount_paise,
        input.pay_period, input.area, input.lng, input.lat, input.starts_at ?? null,
        input.ends_at ?? null, input.shift_start_time, input.shift_end_time,
        input.pay_timing, input.headcount
      ]
    );
    const row = result.rows[0] as Record<string, unknown>;
    return {
      id: String(row.id),
      title: String(row.title),
      category: normalizeCategory(String(row.category)),
      description: String(row.description),
      pay_amount_paise: Number(row.pay_amount_paise),
      pay_period: String(row.pay_period),
      area: String(row.area),
      starts_at: row.starts_at ? new Date(row.starts_at as string).toISOString() : null,
      ends_at: row.ends_at ? new Date(row.ends_at as string).toISOString() : null,
      shift_start_time: toShiftTime(row.shift_start_time),
      shift_end_time: toShiftTime(row.shift_end_time),
      pay_timing: toPayTiming(row.pay_timing),
      headcount: Number(row.headcount),
      status: "open",
      created_at: new Date(row.created_at as string).toISOString()
    };
  }

  async listForEmployer(employerId: string): Promise<EmployerJob[]> {
    const result = await this.pool.query(
      `SELECT j.id, j.title, j.category, j.description, j.pay_amount_paise,
              j.pay_period, j.area, j.starts_at, j.ends_at,
              j.shift_start_time, j.shift_end_time, j.pay_timing, j.headcount,
              j.status, j.created_at,
              COUNT(a.id)::int AS applicant_count
       FROM jobs j
       LEFT JOIN applications a ON a.job_id = j.id
       WHERE j.employer_id = $1 AND j.deleted_at IS NULL
       GROUP BY j.id
       ORDER BY j.created_at DESC, j.id DESC
       LIMIT 100`,
      [employerId]
    );
    return (result.rows as Array<Record<string, unknown>>).map(toEmployerJob);
  }

  async closeJob(jobId: string, employerId: string): Promise<EmployerJob> {
    const existing = await this.pool.query(
      "SELECT employer_id FROM jobs WHERE id = $1 AND deleted_at IS NULL",
      [jobId]
    );
    if (!existing.rows[0]) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
    if (String(existing.rows[0].employer_id) !== employerId) {
      throw new ApiError(403, "JOB_NOT_OWNED", "You can only close your own jobs");
    }
    // Idempotent: closing an already-closed job returns it unchanged.
    await this.pool.query(
      "UPDATE jobs SET status = 'closed', updated_at = now() WHERE id = $1 AND status <> 'closed'",
      [jobId]
    );
    const result = await this.pool.query(
      `SELECT j.id, j.title, j.category, j.description, j.pay_amount_paise,
              j.pay_period, j.area, j.starts_at, j.ends_at,
              j.shift_start_time, j.shift_end_time, j.pay_timing, j.headcount,
              j.status, j.created_at,
              COUNT(a.id)::int AS applicant_count
       FROM jobs j
       LEFT JOIN applications a ON a.job_id = j.id
       WHERE j.id = $1 AND j.deleted_at IS NULL
       GROUP BY j.id`,
      [jobId]
    );
    if (!result.rows[0]) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
    return toEmployerJob(result.rows[0] as Record<string, unknown>);
  }

  private async employerJobById(jobId: string): Promise<EmployerJob> {
    const result = await this.pool.query(
      `SELECT j.id, j.title, j.category, j.description, j.pay_amount_paise,
              j.pay_period, j.area, j.starts_at, j.ends_at,
              j.shift_start_time, j.shift_end_time, j.pay_timing, j.headcount,
              j.status, j.created_at,
              COUNT(a.id)::int AS applicant_count
       FROM jobs j
       LEFT JOIN applications a ON a.job_id = j.id
       WHERE j.id = $1 AND j.deleted_at IS NULL
       GROUP BY j.id`,
      [jobId]
    );
    if (!result.rows[0]) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
    return toEmployerJob(result.rows[0] as Record<string, unknown>);
  }

  async editJob(jobId: string, employerId: string, input: EditJobInput): Promise<EmployerJob> {
    const existing = await this.pool.query(
      `SELECT employer_id, status, starts_at, ends_at,
              (SELECT count(*)::int FROM applications
               WHERE job_id = jobs.id AND status IN ('hired', 'completed')) AS hired_count
       FROM jobs WHERE id = $1 AND deleted_at IS NULL`,
      [jobId]
    );
    const row = existing.rows[0] as {
      employer_id: string; status: string;
      starts_at: Date | string | null; ends_at: Date | string | null;
      hired_count: number;
    } | undefined;
    if (!row) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
    if (String(row.employer_id) !== employerId) {
      throw new ApiError(403, "JOB_NOT_OWNED", "You can only edit your own jobs");
    }
    if (row.status !== "open") {
      throw new ApiError(409, "JOB_NOT_EDITABLE", "Only an open job can be edited; repost it instead");
    }
    if (input.headcount !== undefined && input.headcount < Number(row.hired_count)) {
      throw new ApiError(409, "HEADCOUNT_BELOW_HIRED",
        "Headcount cannot go below the number already hired");
    }
    assertNoContactDetails(input.title, input.description);
    if ((input.shift_start_time === undefined) !== (input.shift_end_time === undefined)) {
      throw new ApiError(400, "VALIDATION_ERROR",
        "shift_start_time and shift_end_time must be sent together");
    }
    if (input.shift_start_time !== undefined &&
        input.shift_start_time === input.shift_end_time) {
      throw new ApiError(400, "VALIDATION_ERROR",
        "shift_end_time must differ from shift_start_time");
    }
    const startsAt = input.starts_at ?? (row.starts_at ? new Date(row.starts_at).toISOString() : null);
    const endsAt = input.ends_at ?? (row.ends_at ? new Date(row.ends_at).toISOString() : null);
    if (startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt)) {
      throw new ApiError(400, "VALIDATION_ERROR", "ends_at must be on or after starts_at");
    }
    const sets: string[] = [];
    const params: unknown[] = [jobId];
    const add = (column: string, value: unknown) => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };
    if (input.title !== undefined) add("title", input.title);
    if (input.category !== undefined) add("category", normalizeCategory(input.category));
    if (input.description !== undefined) add("description", input.description);
    if (input.pay_amount_paise !== undefined) add("pay_amount_paise", input.pay_amount_paise);
    if (input.pay_period !== undefined) add("pay_period", input.pay_period);
    if (input.area !== undefined) add("area", input.area);
    if (input.starts_at !== undefined) add("starts_at", input.starts_at);
    if (input.ends_at !== undefined) add("ends_at", input.ends_at);
    if (input.shift_start_time !== undefined) add("shift_start_time", input.shift_start_time);
    if (input.shift_end_time !== undefined) add("shift_end_time", input.shift_end_time);
    if (input.pay_timing !== undefined) add("pay_timing", input.pay_timing);
    if (input.headcount !== undefined) add("headcount", input.headcount);
    if (input.lat !== undefined && input.lng !== undefined) {
      params.push(input.lng, input.lat);
      sets.push(`location = ST_SetSRID(ST_MakePoint($${params.length - 1}, $${params.length}), 4326)::geography`);
    }
    if (sets.length === 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Nothing to update");
    }
    await this.pool.query(
      `UPDATE jobs SET ${sets.join(", ")}, updated_at = now() WHERE id = $1`,
      params
    );
    return this.employerJobById(jobId);
  }

  async repostJob(jobId: string, employerId: string): Promise<EmployerJob> {
    const existing = await this.pool.query(
      "SELECT employer_id, status, category, title, description FROM jobs WHERE id = $1 AND deleted_at IS NULL",
      [jobId]
    );
    const row = existing.rows[0] as {
      employer_id: string; status: string; category: string;
      title: string; description: string;
    } | undefined;
    if (!row) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
    if (String(row.employer_id) !== employerId) {
      throw new ApiError(403, "JOB_NOT_OWNED", "You can only repost your own jobs");
    }
    if (row.status === "open") {
      throw new ApiError(409, "JOB_STILL_OPEN", "This job is still open; edit it instead");
    }
    // A pre-v2 post may carry contact details the old create path
    // allowed; never republish them. The employer edits them out first.
    assertNoContactDetails(row.title, row.description);
    // Clone as a fresh open job: applicants do not carry over, and stale
    // start/end times are cleared so the repost is not born expired.
    const inserted = await this.pool.query(
      `INSERT INTO jobs (
         employer_id, title, category, description, pay_amount_paise, pay_period,
         area, location, starts_at, ends_at, shift_start_time, shift_end_time,
         pay_timing, headcount, status
       )
       SELECT employer_id, title, $2, description, pay_amount_paise, pay_period,
              area, location, NULL, NULL, shift_start_time, shift_end_time,
              pay_timing, headcount, 'open'
       FROM jobs WHERE id = $1
       RETURNING id`,
      [jobId, normalizeCategory(String(row.category))]
    );
    return this.employerJobById(String((inserted.rows[0] as { id: string }).id));
  }


  async listGuestJobs(query: GuestJobsQuery): Promise<{ jobs: GuestJob[]; nextCursor: string | null }> {
    const hasLocation = query.lat !== undefined && query.lng !== undefined;
    const params: unknown[] = [];
    const where: string[] = ["j.status = 'open'", "j.deleted_at IS NULL"];

    let distanceExpr = "NULL::double precision";
    if (hasLocation) {
      params.push(query.lng, query.lat);
      // Snap both points to the ~550 m grid first; the distance is then
      // banded to the nearest 500 m in SQL, so the value used for
      // ordering, display and the pagination cursor is the same
      // approximate value and never an exact distance.
      const searchPoint = `ST_SnapToGrid(ST_SetSRID(ST_MakePoint($${params.length - 1}, $${params.length}), 4326), ${LOCATION_SNAP_GRID_DEGREES})::geography`;
      const jobPoint = `ST_SnapToGrid(j.location::geometry, ${LOCATION_SNAP_GRID_DEGREES})::geography`;
      distanceExpr = `GREATEST(500, round(ST_Distance(${jobPoint}, ${searchPoint}) / 500) * 500)`;
      params.push(query.radiusM);
      where.push(`ST_DWithin(${jobPoint}, ${searchPoint}, $${params.length})`);
    }
    if (query.category) {
      // Match the canonical slug and any pre-normalisation display
      // label still stored on older rows (slugified in SQL).
      params.push(categoryMatchKeys(query.category));
      where.push(`trim(regexp_replace(lower(j.category), '[^a-z0-9]+', '_', 'g'), '_') = ANY($${params.length}::text[])`);
    }
    if (query.area) { params.push(`%${escapeLike(query.area)}%`); where.push(`j.area ILIKE $${params.length} ESCAPE '\\'`); }
    if (query.q) { params.push(`%${escapeLike(query.q)}%`); where.push(`(j.title ILIKE $${params.length} ESCAPE '\\' OR j.description ILIKE $${params.length} ESCAPE '\\' OR j.area ILIKE $${params.length} ESCAPE '\\' OR j.category ILIKE $${params.length} ESCAPE '\\')`); }
    if (query.payPeriod) { params.push(query.payPeriod); where.push(`j.pay_period = $${params.length}`); }
    if (query.minPayPaise !== undefined && query.maxPayPaise !== undefined &&
        query.minPayPaise > query.maxPayPaise) {
      throw new ApiError(400, "VALIDATION_ERROR", "min_pay_paise must not exceed max_pay_paise");
    }
    if (query.minPayPaise !== undefined) { params.push(query.minPayPaise); where.push(`j.pay_amount_paise >= $${params.length}`); }
    if (query.maxPayPaise !== undefined) { params.push(query.maxPayPaise); where.push(`j.pay_amount_paise <= $${params.length}`); }

    let cursorWhere = "";
    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      // A cursor is only valid for the ordering that minted it:
      // distance order with lat/lng, newest-first without. Reusing
      // one across modes would silently skip or repeat jobs, so the
      // client must restart paging when the search mode changes.
      if (hasLocation !== (cursor.d !== null)) {
        throw new ApiError(400, "VALIDATION_ERROR",
          "Cursor does not match this search; restart paging without a cursor");
      }
      if (hasLocation && cursor.d !== null) {
        params.push(cursor.d, cursor.id);
        cursorWhere = `WHERE (distance_m, id) > ($${params.length - 1}, $${params.length}::uuid)`;
      } else {
        params.push(cursor.c, cursor.id);
        cursorWhere = `WHERE (created_at, id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
    }
    params.push(query.limit + 1);
    const order = hasLocation ? "distance_m ASC, id ASC" : "created_at DESC, id DESC";
    const sql = `
      SELECT * FROM (
        SELECT j.id, j.title, j.category, j.description, j.pay_amount_paise, j.pay_period,
               j.area, j.starts_at, j.ends_at, j.shift_start_time, j.shift_end_time,
               j.pay_timing, j.status, j.created_at, j.headcount,
               u.display_name AS employer_name,
               (SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id
                 AND a.status IN ('applied', 'shortlisted', 'offered', 'hired')) AS applicant_count,
               ${distanceExpr} AS distance_m
        FROM jobs j
        JOIN users u ON u.id = j.employer_id
        WHERE ${where.join(" AND ")}
      ) guest_jobs
      ${cursorWhere}
      ORDER BY ${order}
      LIMIT $${params.length}`;
    const result = await this.pool.query(sql, params);
    const rows = result.rows as Array<Record<string, unknown>>;
    const page = rows.slice(0, query.limit);
    const jobs: GuestJob[] = page.map(toGuestJob);
      shift_start_time: toShiftTime(row.shift_start_time),
      shift_end_time: toShiftTime(row.shift_end_time),
      pay_timing: toPayTiming(row.pay_timing),
    let nextCursor: string | null = null;
    if (rows.length > query.limit && page.length > 0) {
      const last = page[page.length - 1];
      const lastRow = rows[page.length - 1];
      nextCursor = encodeCursor({
        // The SQL sort key is already the snapped, rounded distance;
        // approximateDistance is applied again so the cursor can never
        // carry a more precise value than the public distance_m.
        d: approximateDistance(lastRow.distance_m === null ? null : Number(lastRow.distance_m)),
        c: new Date(last.created_at as string).toISOString(),
        id: String(last.id)
      });
    }
    return { jobs, nextCursor };
  }
  async getGuestJob(id: string): Promise<GuestJob | null> {
    const result = await this.pool.query(
      `SELECT j.id, j.title, j.category, j.description, j.pay_amount_paise, j.pay_period,
              j.area, j.starts_at, j.ends_at, j.shift_start_time, j.shift_end_time,
              j.pay_timing, j.status, j.created_at, j.headcount,
              u.display_name AS employer_name,
              (SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id
                AND a.status IN ('applied', 'shortlisted', 'offered', 'hired')) AS applicant_count
       FROM jobs j JOIN users u ON u.id = j.employer_id
       WHERE j.id = $1 AND j.status = 'open' AND j.deleted_at IS NULL`, [id]);
    return result.rows[0] ? toGuestJob(result.rows[0] as Record<string, unknown>) : null;
  }
  async jobsMeta(): Promise<JobsMeta> {
    const totals = await this.pool.query(
      `SELECT COUNT(*)::int AS open_jobs,
              COUNT(DISTINCT employer_id)::int AS employers
       FROM jobs WHERE status = 'open' AND deleted_at IS NULL`
    );
    const areas = await this.pool.query(
      `SELECT area, COUNT(*)::int AS count FROM jobs
       WHERE status = 'open' AND deleted_at IS NULL
       GROUP BY area ORDER BY count DESC, area ASC LIMIT 12`
    );
    const categories = await this.pool.query(
      `SELECT category, COUNT(*)::int AS count FROM jobs
       WHERE status = 'open' AND deleted_at IS NULL
       GROUP BY category`
    );
    const combos = await this.pool.query(
      `SELECT area, category, COUNT(*)::int AS count FROM jobs
       WHERE status = 'open' AND deleted_at IS NULL
       GROUP BY area, category`
    );
    const pay = await this.pool.query(
      `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY pay_amount_paise) AS median,
              MIN(pay_amount_paise) AS min, MAX(pay_amount_paise) AS max,
              COUNT(*)::int AS sample
       FROM jobs WHERE status = 'open' AND deleted_at IS NULL
         AND pay_period IN ('day', 'shift')`
    );
    const row = totals.rows[0] as Record<string, unknown>;
    const payRow = pay.rows[0] as Record<string, unknown>;
    return {
      open_jobs: Number(row.open_jobs ?? 0),
      employers: Number(row.employers ?? 0),
      areas: (areas.rows as Array<Record<string, unknown>>).map((r) => ({ area: String(r.area), count: Number(r.count) })),
      categories: mergeCategoryCounts(
        categories.rows as Array<Record<string, unknown>>).slice(0, 20),
      area_categories: mergeAreaCategoryCounts(
        combos.rows as Array<Record<string, unknown>>).slice(0, 100),
      pay: Number(payRow.sample ?? 0) > 0 ? {
        median_day_paise: Math.round(Number(payRow.median)),
        min_day_paise: Number(payRow.min), max_day_paise: Number(payRow.max),
        sample: Number(payRow.sample)
      } : null
    };
  }
}
