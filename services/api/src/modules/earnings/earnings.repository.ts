import type { DbPool } from "../../db";
import { ApiError } from "../../errors";
import { normalizeCategory } from "../jobs/categories";

/**
 * Worker earnings, derived at read time from completed applications.
 *
 * There is no ledger table and no payment has moved: payouts are not
 * live yet, so every amount here is *expected*, never paid. The schema
 * records no worked units (hours/days actually worked), so the expected
 * amount for one completed job is exactly one unit of the job's listed
 * pay: `pay_amount_paise` for its `pay_period` (hour/day/shift/month).
 * If units are ever recorded, this derivation must change with them.
 * Amounts are integer paise; months are UTC months of completion.
 */

export type PayPeriod = "hour" | "day" | "shift" | "month";

export interface EarningsItem {
  application_id: string;
  job_id: string;
  job_title: string;
  category: string;
  area: string;
  employer_display_name: string | null;
  pay_period: PayPeriod;
  expected_amount_paise: number;
  status: "expected";
  completed_at: string;
}

export interface EarningsMonth {
  month: string; // YYYY-MM, UTC
  expected_paise: number;
  completed_jobs: number;
}

export interface Earnings {
  summary: {
    currency: "INR";
    status: "expected";
    payouts: "coming_soon";
    expected_total_paise: number;
    completed_jobs: number;
  };
  monthly: EarningsMonth[]; // last 12 UTC months, oldest first, zero-filled
  history: {
    items: EarningsItem[];
    next_cursor: string | null;
  };
}

export interface EarningsRepository {
  getEarnings(
    userId: string,
    options: { limit: number; cursor?: string }
  ): Promise<Earnings>;
}

interface Cursor {
  t: string; // completed_at ISO timestamp
  id: string; // application id, tie-breaker
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeEarningsCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeEarningsCursor(raw: string): Cursor {
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8")
    ) as Partial<Cursor>;
    if (
      typeof parsed.t !== "string" ||
      typeof parsed.id !== "string" ||
      !UUID_RE.test(parsed.id) ||
      Number.isNaN(Date.parse(parsed.t))
    ) {
      throw new Error("bad cursor");
    }
    return { t: new Date(parsed.t).toISOString(), id: parsed.id };
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid cursor");
  }
}

function toItem(row: Record<string, unknown>): EarningsItem {
  return {
    application_id: String(row.application_id),
    job_id: String(row.job_id),
    job_title: String(row.job_title),
    category: normalizeCategory(String(row.category)),
    area: String(row.area),
    employer_display_name: row.employer_display_name
      ? String(row.employer_display_name)
      : null,
    pay_period: String(row.pay_period) as PayPeriod,
    expected_amount_paise: Number(row.expected_amount_paise),
    status: "expected",
    completed_at: new Date(row.completed_at as string).toISOString()
  };
}

export class PgEarningsRepository implements EarningsRepository {
  constructor(private pool: DbPool) {}

  async getEarnings(
    userId: string,
    options: { limit: number; cursor?: string }
  ): Promise<Earnings> {
    const limit = Math.min(Math.max(options.limit, 1), 50);
    const cursor = options.cursor
      ? decodeEarningsCursor(options.cursor)
      : undefined;

    // A deleted account's still-valid token must not read earnings.
    const user = await this.pool.query(
      "SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL",
      [userId]
    );
    if (!user.rows[0]) {
      throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
    }

    const summaryResult = await this.pool.query(
      `SELECT COALESCE(SUM(j.pay_amount_paise), 0)::bigint AS expected_total_paise,
              count(*)::int AS completed_jobs
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       WHERE a.worker_id = $1 AND a.status = 'completed'`,
      [userId]
    );
    const summaryRow = summaryResult.rows[0] as Record<string, unknown>;

    const monthlyResult = await this.pool.query(
      `WITH months AS (
         SELECT generate_series(
           date_trunc('month', now() AT TIME ZONE 'UTC') - interval '11 months',
           date_trunc('month', now() AT TIME ZONE 'UTC'),
           interval '1 month'
         ) AS month_start
       ),
       totals AS (
         SELECT date_trunc('month',
                  COALESCE(a.outcome_at, a.updated_at) AT TIME ZONE 'UTC'
                ) AS month_start,
                SUM(j.pay_amount_paise)::bigint AS expected_paise,
                count(*)::int AS completed_jobs
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         WHERE a.worker_id = $1 AND a.status = 'completed'
         GROUP BY 1
       )
       SELECT to_char(m.month_start, 'YYYY-MM') AS month,
              COALESCE(t.expected_paise, 0)::bigint AS expected_paise,
              COALESCE(t.completed_jobs, 0)::int AS completed_jobs
       FROM months m
       LEFT JOIN totals t ON t.month_start = m.month_start
       ORDER BY m.month_start ASC`,
      [userId]
    );

    const params: unknown[] = [userId];
    let cursorWhere = "";
    if (cursor) {
      params.push(cursor.t, cursor.id);
      cursorWhere =
        `AND (COALESCE(a.outcome_at, a.updated_at), a.id) < ` +
        `($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
    }
    params.push(limit + 1);
    const historyResult = await this.pool.query(
      `SELECT a.id AS application_id, j.id AS job_id, j.title AS job_title,
              j.category, j.area, e.display_name AS employer_display_name,
              j.pay_period, j.pay_amount_paise AS expected_amount_paise,
              COALESCE(a.outcome_at, a.updated_at) AS completed_at
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       LEFT JOIN users e ON e.id = j.employer_id
       WHERE a.worker_id = $1 AND a.status = 'completed' ${cursorWhere}
       ORDER BY COALESCE(a.outcome_at, a.updated_at) DESC, a.id DESC
       LIMIT $${params.length}`,
      params
    );
    const rows = historyResult.rows as Array<Record<string, unknown>>;
    const page = rows.slice(0, limit).map(toItem);
    const last = page[page.length - 1];
    const nextCursor =
      rows.length > limit && last
        ? encodeEarningsCursor({ t: last.completed_at, id: last.application_id })
        : null;

    return {
      summary: {
        currency: "INR",
        status: "expected",
        payouts: "coming_soon",
        expected_total_paise: Number(summaryRow.expected_total_paise ?? 0),
        completed_jobs: Number(summaryRow.completed_jobs ?? 0)
      },
      monthly: (monthlyResult.rows as Array<Record<string, unknown>>).map(
        (row) => ({
          month: String(row.month),
          expected_paise: Number(row.expected_paise ?? 0),
          completed_jobs: Number(row.completed_jobs ?? 0)
        })
      ),
      history: { items: page, next_cursor: nextCursor }
    };
  }
}
