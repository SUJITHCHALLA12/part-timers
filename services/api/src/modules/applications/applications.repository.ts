import type { DbPool } from "../../db";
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

export interface EmployerApplicantResult {
  id: string;
  status: ApplicationStatus;
  created_at: string;
  worker_name: string | null;
  worker_area: string | null;
}

export interface ContactDetails {
  contact_phone: string;
  area: string;
  lat: number;
  lng: number;
}

export type EmployerApplicationAction = "shortlisted" | "rejected" | "hired";

export interface ApplicationsRepository {
  listForWorker(workerId: string): Promise<WorkerApplicationResult[]>;
  listForJob(jobId: string, employerId: string): Promise<EmployerApplicantResult[]>;
  updateForEmployer(
    applicationId: string,
    employerId: string,
    status: EmployerApplicationAction
  ): Promise<ApplicationResult>;
  getHiredContact(applicationId: string, userId: string): Promise<ContactDetails>;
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
  constructor(private pool: DbPool) {}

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

  async listForJob(jobId: string, employerId: string): Promise<EmployerApplicantResult[]> {
    const job = await this.pool.query(
      "SELECT employer_id FROM jobs WHERE id = $1 AND deleted_at IS NULL",
      [jobId]
    );
    if (!job.rows[0]) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
    if (String(job.rows[0].employer_id) !== employerId) {
      throw new ApiError(403, "JOB_NOT_OWNED", "You can only review applicants for your own jobs");
    }

    const result = await this.pool.query(
      `SELECT a.id, a.status, a.created_at,
              u.display_name AS worker_name, u.area AS worker_area
       FROM applications a
       JOIN users u ON u.id = a.worker_id
       WHERE a.job_id = $1
       ORDER BY a.created_at ASC, a.id ASC`,
      [jobId]
    );
    return (result.rows as Array<{
      id: string;
      status: ApplicationStatus;
      created_at: Date | string;
      worker_name: string | null;
      worker_area: string | null;
    }>).map((row) => ({
      id: row.id,
      status: row.status,
      created_at: new Date(row.created_at).toISOString(),
      worker_name: row.worker_name,
      worker_area: row.worker_area
    }));
  }

  async updateForEmployer(
    applicationId: string,
    employerId: string,
    status: EmployerApplicationAction
  ): Promise<ApplicationResult> {
    const client = await this.pool.connect();
    let inTransaction = false;
    try {
      await client.query("BEGIN");
      inTransaction = true;
      const selected = await client.query(
        `SELECT a.job_id, a.status AS application_status, j.employer_id,
                j.status AS job_status, j.headcount
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         WHERE a.id = $1 AND j.deleted_at IS NULL
         FOR UPDATE OF j, a`,
        [applicationId]
      );
      const current = selected.rows[0] as {
        job_id: string;
        application_status: ApplicationStatus;
        employer_id: string;
        job_status: string;
        headcount: number;
      } | undefined;
      if (!current) throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
      if (String(current.employer_id) !== employerId) {
        throw new ApiError(403, "APPLICATION_NOT_OWNED", "You can only manage applicants for your own jobs");
      }

      if (status === "hired" && current.job_status === "filled") {
        throw new ApiError(409, "JOB_FULL", "This job has reached its hiring limit");
      }

      const allowed = status === "shortlisted"
        ? current.application_status === "applied" && current.job_status === "open"
        : status === "rejected"
          ? current.application_status === "applied" || current.application_status === "shortlisted"
          : (current.application_status === "applied" || current.application_status === "shortlisted") &&
            current.job_status === "open";
      if (!allowed) {
        throw new ApiError(409, "INVALID_APPLICATION_TRANSITION", "This application cannot move to that status");
      }

      if (status === "hired") {
        const hired = await client.query(
          "SELECT count(*)::integer AS count FROM applications WHERE job_id = $1 AND status = 'hired'",
          [current.job_id]
        );
        if (Number(hired.rows[0].count) >= Number(current.headcount)) {
          throw new ApiError(409, "JOB_FULL", "This job has reached its hiring limit");
        }
      }

      const changed = await client.query(
        `UPDATE applications SET status = $2, updated_at = now()
         WHERE id = $1
         RETURNING id, job_id, status, created_at`,
        [applicationId, status]
      );
      if (status === "hired") {
        const hired = await client.query(
          "SELECT count(*)::integer AS count FROM applications WHERE job_id = $1 AND status = 'hired'",
          [current.job_id]
        );
        if (Number(hired.rows[0].count) >= Number(current.headcount)) {
          await client.query(
            "UPDATE jobs SET status = 'filled', updated_at = now() WHERE id = $1",
            [current.job_id]
          );
        }
      }

      await client.query("COMMIT");
      inTransaction = false;
      return toApplication(changed.rows[0] as ApplicationRow);
    } catch (error) {
      if (inTransaction) await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getHiredContact(applicationId: string, userId: string): Promise<ContactDetails> {
    const result = await this.pool.query(
      `SELECT a.worker_id, a.status, j.employer_id, j.area,
              ST_Y(j.location::geometry) AS lat,
              ST_X(j.location::geometry) AS lng,
              employer.phone_e164 AS employer_phone,
              worker.phone_e164 AS worker_phone
       FROM applications a
       JOIN jobs j ON j.id = a.job_id
       JOIN users employer ON employer.id = j.employer_id
       JOIN users worker ON worker.id = a.worker_id
       WHERE a.id = $1 AND j.deleted_at IS NULL`,
      [applicationId]
    );
    const row = result.rows[0] as {
      worker_id: string;
      status: ApplicationStatus;
      employer_id: string;
      area: string;
      lat: number;
      lng: number;
      employer_phone: string;
      worker_phone: string;
    } | undefined;
    if (!row) throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
    if (row.worker_id !== userId && row.employer_id !== userId) {
      throw new ApiError(403, "CONTACT_FORBIDDEN", "You are not part of this hire");
    }
    if (row.status !== "hired") {
      throw new ApiError(409, "CONTACT_NOT_AVAILABLE", "Contact details are available after hiring");
    }
    return {
      contact_phone: row.worker_id === userId ? row.employer_phone : row.worker_phone,
      area: row.area,
      lat: Number(row.lat),
      lng: Number(row.lng)
    };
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
