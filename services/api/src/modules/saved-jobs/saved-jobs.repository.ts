import type { DbPool } from "../../db";
import { ApiError } from "../../errors";
import { normalizeCategory } from "../jobs/categories";
import {
  toPayTiming, toShiftTime, type PayTiming
} from "../jobs/jobs.repository";

export interface SavedJob {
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
  status: string;
  created_at: string;
  employer_name: string | null;
  applicant_count: number;
  headcount: number;
  saved_at: string;
}

export interface SavedJobsRepository {
  save(userId: string, jobId: string): Promise<{ saved: true }>;
  unsave(userId: string, jobId: string): Promise<{ saved: false }>;
  list(userId: string): Promise<SavedJob[]>;
}

export class PgSavedJobsRepository implements SavedJobsRepository {
  constructor(private pool: DbPool) {}

  async save(userId: string, jobId: string): Promise<{ saved: true }> {
    const job = await this.pool.query(
      "SELECT employer_id FROM jobs WHERE id = $1 AND deleted_at IS NULL",
      [jobId]
    );
    if (!job.rows[0]) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
    if (String(job.rows[0].employer_id) === userId) {
      throw new ApiError(403, "CANNOT_SAVE_OWN_JOB", "You cannot save your own job");
    }
    // Idempotent: saving twice is one row, no error (weak-network safe).
    await this.pool.query(
      `INSERT INTO saved_jobs (user_id, job_id) VALUES ($1, $2)
       ON CONFLICT (user_id, job_id) DO NOTHING`,
      [userId, jobId]
    );
    return { saved: true };
  }

  async unsave(userId: string, jobId: string): Promise<{ saved: false }> {
    // Idempotent too: removing a job that was never saved is fine.
    await this.pool.query(
      "DELETE FROM saved_jobs WHERE user_id = $1 AND job_id = $2",
      [userId, jobId]
    );
    return { saved: false };
  }

  async list(userId: string): Promise<SavedJob[]> {
    const result = await this.pool.query(
      `SELECT j.id, j.title, j.category, j.description, j.pay_amount_paise,
              j.pay_period, j.area, j.starts_at, j.ends_at, j.shift_start_time,
              j.shift_end_time, j.pay_timing, j.status,
              j.created_at, j.headcount,
              u.display_name AS employer_name,
              (SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id
                AND a.status IN ('applied', 'shortlisted', 'offered', 'hired'))
                AS applicant_count,
              s.created_at AS saved_at
       FROM saved_jobs s
       JOIN jobs j ON j.id = s.job_id
       JOIN users u ON u.id = j.employer_id
       WHERE s.user_id = $1 AND j.deleted_at IS NULL
       ORDER BY s.created_at DESC, s.job_id DESC
       LIMIT 100`,
      [userId]
    );
    return (result.rows as Array<Record<string, unknown>>).map((row) => ({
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
      status: String(row.status),
      created_at: new Date(row.created_at as string).toISOString(),
      employer_name: row.employer_name ? String(row.employer_name) : null,
      applicant_count: Number(row.applicant_count ?? 0),
      headcount: Number(row.headcount ?? 1),
      saved_at: new Date(row.saved_at as string).toISOString()
    }));
  }
}
