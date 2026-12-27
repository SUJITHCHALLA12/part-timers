import type { Pool } from "pg";
import { ApiError } from "../../errors";

export type ApplicationStatus = "applied" | "shortlisted" | "hired" | "rejected" | "withdrawn";

export interface ApplicationResult {
  id: string;
  job_id: string;
  status: ApplicationStatus;
  created_at: string;
}

export interface WorkerApplicationResult extends ApplicationResult {
  title: string;
  category: string;
  pay_amount_paise: number;
  pay_period: string;
  area: string;
  starts_at: string | null;
}

export interface ApplicationsRepository {
  listForWorker(workerId: string): Promise<WorkerApplicationResult[]>;
  apply(jobId: string, workerId: string): Promise<ApplicationResult>;
  withdraw(applicationId: string, workerId: string): Promise<ApplicationResult>;
}

interface ApplicationRow {
  id: string;
  job_id: string;
  status: ApplicationStatus;
  created_at: Date | string;
}

interface WorkerApplicationRow extends ApplicationRow {
  title: string;
  category: string;
  pay_amount_paise: number;
  pay_period: string;
  area: string;
  starts_at: Date | string | null;
}

function toApplication(row: ApplicationRow): ApplicationResult {
  return {
    id: row.id,
    job_id: row.job_id,
    status: row.status,
    created_at: new Date(row.created_at).toISOString()
  };
}

export class PgApplicationsRepository implements ApplicationsRepository {
  constructor(private pool: Pool) {}

  async listForWorker(workerId: string): Promise<WorkerApplicationResult[]> {
    const result = await this.pool.query(
      `SELECT a.id, a.job_id, a.status, a.created_at,
              j.title, j.category, j.pay_amount_paise, j.pay_period, j.area, j.starts_at
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       WHERE a.worker_id = $1
       ORDER BY a.created_at DESC, a.id DESC`,
      [workerId]
    );
    return (result.rows as WorkerApplicationRow[]).map((row) => ({
      ...toApplication(row),
      title: row.title,
      category: row.category,
      pay_amount_paise: row.pay_amount_paise,
      pay_period: row.pay_period,
      area: row.area,
      starts_at: row.starts_at === null ? null : new Date(row.starts_at).toISOString()
    }));
  }

  async apply(jobId: string, workerId: string): Promise<ApplicationResult> {
    const client = await this.pool.connect();
    let inTransaction = false;
    try {
      await client.query("BEGIN");
      inTransaction = true;
      const job = await client.query(
        `SELECT employer_id, status FROM jobs
         WHERE id = $1 AND deleted_at IS NULL
         FOR UPDATE`,
        [jobId]
      );
      if (!job.rows[0]) {
        throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
      }
      if (String(job.rows[0].employer_id) === workerId) {
        throw new ApiError(403, "CANNOT_APPLY_TO_OWN_JOB", "You cannot apply to your own job");
      }
      if (job.rows[0].status !== "open") {
        throw new ApiError(409, "JOB_NOT_OPEN", "This job is no longer accepting applications");
      }

      const inserted = await client.query(
        `INSERT INTO applications (job_id, worker_id, status)
         VALUES ($1, $2, 'applied')
         ON CONFLICT (job_id, worker_id)
           WHERE status IN ('applied', 'shortlisted', 'hired')
         DO NOTHING
         RETURNING id, job_id, status, created_at`,
        [jobId, workerId]
      );
      if (!inserted.rows[0]) {
        throw new ApiError(409, "APPLICATION_EXISTS", "You already have an active application for this job");
      }

      await client.query("COMMIT");
      inTransaction = false;
      return toApplication(inserted.rows[0] as ApplicationRow);
    } catch (error) {
      if (inTransaction) {
        await client.query("ROLLBACK").catch(() => undefined);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async withdraw(applicationId: string, workerId: string): Promise<ApplicationResult> {
    const changed = await this.pool.query(
      `UPDATE applications
       SET status = 'withdrawn', updated_at = now()
       WHERE id = $1 AND worker_id = $2 AND status = 'applied'
       RETURNING id, job_id, status, created_at`,
      [applicationId, workerId]
    );
    if (changed.rows[0]) {
      return toApplication(changed.rows[0] as ApplicationRow);
    }

    const existing = await this.pool.query(
      "SELECT status FROM applications WHERE id = $1 AND worker_id = $2",
      [applicationId, workerId]
    );
    if (!existing.rows[0]) {
      throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
    }
    throw new ApiError(409, "APPLICATION_NOT_WITHDRAWABLE", "This application can no longer be withdrawn");
  }
}
