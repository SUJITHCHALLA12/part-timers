import type { PoolClient } from "pg";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";
import { insertNotification } from "../notifications/notifications.repository";

export type ApplicationStatus =
  | "applied" | "shortlisted" | "offered" | "hired"
  | "rejected" | "withdrawn" | "declined";

/**
 * Daily offer cap for employers who are not verified yet
 * (users.employer_verified_at IS NULL). An offer is the step that can
 * lead to a phone reveal, so unverified accounts get a small rolling
 * 24-hour budget: enough for a real local hiring day, too small for
 * harvesting worker numbers at scale. Verified employers are uncapped.
 */
export const UNVERIFIED_EMPLOYER_DAILY_OFFER_CAP = 5;

/**
 * Employer-driven transitions. Hiring is deliberately absent: an
 * employer can only offer; 'hired' is reached when the worker accepts.
 */
export function canEmployerTransition(
  from: ApplicationStatus,
  to: EmployerApplicationAction
): boolean {
  switch (to) {
    case "shortlisted": return from === "applied";
    case "offered": return from === "shortlisted";
    case "rejected":
      return from === "applied" || from === "shortlisted" || from === "offered";
  }
}

/** Worker responses to an offer; only an outstanding offer can be answered. */
export function canWorkerRespondToOffer(from: ApplicationStatus): boolean {
  return from === "offered";
}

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

export type EmployerApplicationAction = "shortlisted" | "offered" | "rejected";

export interface ApplicationsRepository {
  listForWorker(workerId: string): Promise<WorkerApplicationResult[]>;
  listForJob(jobId: string, employerId: string): Promise<EmployerApplicantResult[]>;
  updateForEmployer(
    applicationId: string,
    employerId: string,
    status: EmployerApplicationAction
  ): Promise<ApplicationResult>;
  respondToOffer(
    applicationId: string,
    workerId: string,
    accept: boolean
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
        `SELECT a.job_id, a.worker_id, a.status AS application_status, j.employer_id, j.title AS job_title,
                j.status AS job_status, j.headcount
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         WHERE a.id = $1 AND j.deleted_at IS NULL
         FOR UPDATE OF j, a`,
        [applicationId]
      );
      const current = selected.rows[0] as {
        job_id: string;
        worker_id: string;
        job_title: string;
        application_status: ApplicationStatus;
        employer_id: string;
        job_status: string;
        headcount: number;
      } | undefined;
      if (!current) throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
      if (String(current.employer_id) !== employerId) {
        throw new ApiError(403, "APPLICATION_NOT_OWNED", "You can only manage applicants for your own jobs");
      }

      if (status === "offered" && current.job_status === "filled") {
        throw new ApiError(409, "JOB_FULL", "This job has reached its hiring limit");
      }

      const allowed = canEmployerTransition(current.application_status, status) &&
        (status === "rejected" || current.job_status === "open");
      if (!allowed) {
        throw new ApiError(409, "INVALID_APPLICATION_TRANSITION", "This application cannot move to that status");
      }

      if (status === "offered") {
        const hired = await client.query(
          "SELECT count(*)::integer AS count FROM applications WHERE job_id = $1 AND status = 'hired'",
          [current.job_id]
        );
        if (Number(hired.rows[0].count) >= Number(current.headcount)) {
          throw new ApiError(409, "JOB_FULL", "This job has reached its hiring limit");
        }
        await this.enforceOfferCap(client, employerId);
      }

      const changed = await client.query(
        `UPDATE applications
         SET status = $2, updated_at = now(),
             offered_at = CASE WHEN $2 = 'offered' THEN now() ELSE offered_at END,
             offer_responded_at = CASE WHEN $2 = 'offered' THEN NULL ELSE offer_responded_at END
         WHERE id = $1
         RETURNING id, job_id, status, created_at`,
        [applicationId, status]
      );
      if (status === "offered") {
        await client.query(
          `INSERT INTO application_events (application_id, actor_id, event)
           VALUES ($1, $2, 'offered')`,
          [applicationId, employerId]
        );
      }
      await insertNotification(client, {
        userId: String(current.worker_id),
        type: status === "offered" ? "offer_received"
          : status === "shortlisted" ? "application_shortlisted"
          : "application_rejected",
        title: status === "offered" ? "You have a job offer"
          : status === "shortlisted" ? "You were shortlisted"
          : "Application update",
        body: status === "offered"
          ? `The employer offered you "${current.job_title}". Accept to share contact details.`
          : status === "shortlisted"
            ? `You were shortlisted for "${current.job_title}".`
            : `Your application for "${current.job_title}" was not selected this time.`,
        jobId: current.job_id,
        applicationId
      });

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

  private async enforceOfferCap(client: PoolClient, employerId: string): Promise<void> {
    // Lock the employer row so parallel offers cannot race past the cap.
    const employer = await client.query(
      "SELECT employer_verified_at FROM users WHERE id = $1 FOR UPDATE",
      [employerId]
    );
    if (employer.rows[0]?.employer_verified_at) return;
    const offers = await client.query(
      `SELECT count(*)::integer AS count FROM application_events
       WHERE actor_id = $1 AND event = 'offered'
         AND created_at >= now() - interval '24 hours'`,
      [employerId]
    );
    if (Number(offers.rows[0].count) >= UNVERIFIED_EMPLOYER_DAILY_OFFER_CAP) {
      throw new ApiError(
        429,
        "OFFER_LIMIT_REACHED",
        "You have reached today's offer limit. Verify your employer account or try again tomorrow."
      );
    }
  }

  async respondToOffer(
    applicationId: string,
    workerId: string,
    accept: boolean
  ): Promise<ApplicationResult> {
    const client = await this.pool.connect();
    let inTransaction = false;
    try {
      await client.query("BEGIN");
      inTransaction = true;
      const selected = await client.query(
        `SELECT a.job_id, a.worker_id, a.status AS application_status,
                j.employer_id, j.title AS job_title,
                j.status AS job_status, j.headcount
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         WHERE a.id = $1 AND j.deleted_at IS NULL
         FOR UPDATE OF j, a`,
        [applicationId]
      );
      const current = selected.rows[0] as {
        job_id: string;
        worker_id: string;
        employer_id: string;
        job_title: string;
        application_status: ApplicationStatus;
        job_status: string;
        headcount: number;
      } | undefined;
      if (!current) throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
      if (String(current.worker_id) !== workerId) {
        throw new ApiError(403, "APPLICATION_NOT_OWNED", "This offer is not yours to answer");
      }
      if (!canWorkerRespondToOffer(current.application_status)) {
        throw new ApiError(409, "INVALID_APPLICATION_TRANSITION", "There is no outstanding offer on this application");
      }

      let next: ApplicationStatus = "declined";
      if (accept) {
        if (current.job_status !== "open") {
          throw new ApiError(409, "JOB_FULL", "This job has reached its hiring limit");
        }
        const hired = await client.query(
          "SELECT count(*)::integer AS count FROM applications WHERE job_id = $1 AND status = 'hired'",
          [current.job_id]
        );
        if (Number(hired.rows[0].count) >= Number(current.headcount)) {
          throw new ApiError(409, "JOB_FULL", "This job has reached its hiring limit");
        }
        next = "hired";
      }

      const changed = await client.query(
        `UPDATE applications
         SET status = $2, updated_at = now(), offer_responded_at = now()
         WHERE id = $1
         RETURNING id, job_id, status, created_at`,
        [applicationId, next]
      );
      await client.query(
        `INSERT INTO application_events (application_id, actor_id, event)
         VALUES ($1, $2, $3)`,
        [applicationId, workerId, accept ? "offer_accepted" : "offer_declined"]
      );
      await insertNotification(client, {
        userId: String(current.employer_id),
        type: accept ? "offer_accepted" : "offer_declined",
        title: accept ? "Offer accepted" : "Offer declined",
        body: accept
          ? `The worker accepted your offer for "${current.job_title}". Contact details are now shared.`
          : `The worker declined your offer for "${current.job_title}".`,
        jobId: current.job_id,
        applicationId
      });
      if (next === "hired") {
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
      // No phone before the worker accepts an offer ('hired' is only
      // reached through acceptance, apart from pre-offer-flow hires).
      throw new ApiError(409, "CONTACT_NOT_AVAILABLE", "Contact details are shared after the worker accepts the offer");
    }
    // Log every reveal (who/when, never the number) before returning it;
    // if the log write fails the reveal fails closed.
    await this.pool.query(
      `INSERT INTO application_events (application_id, actor_id, event)
       VALUES ($1, $2, 'contact_revealed')`,
      [applicationId, userId]
    );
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
        `SELECT employer_id, status, title FROM jobs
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
           WHERE status IN ('applied', 'shortlisted', 'offered', 'hired')
         DO NOTHING
         RETURNING id, job_id, status, created_at`,
        [jobId, workerId]
      );
      if (!inserted.rows[0]) {
        throw new ApiError(409, "APPLICATION_EXISTS", "You already have an active application for this job");
      }
      await insertNotification(client, {
        userId: String(job.rows[0].employer_id),
        type: "application_received",
        title: "New application",
        body: `A worker applied for "${String(job.rows[0].title)}".`,
        jobId,
        applicationId: String((inserted.rows[0] as ApplicationRow).id)
      });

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
    const client = await this.pool.connect();
    let inTransaction = false;
    try {
      await client.query("BEGIN");
      inTransaction = true;
      const changed = await client.query(
        `UPDATE applications
         SET status = 'withdrawn', updated_at = now()
         WHERE id = $1 AND worker_id = $2 AND status IN ('applied', 'shortlisted')
         RETURNING id, job_id, status, created_at`,
        [applicationId, workerId]
      );
      if (!changed.rows[0]) {
        const existing = await client.query(
          "SELECT status FROM applications WHERE id = $1 AND worker_id = $2",
          [applicationId, workerId]
        );
        if (!existing.rows[0]) {
          throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
        }
        throw new ApiError(409, "APPLICATION_NOT_WITHDRAWABLE", "This application can no longer be withdrawn");
      }
      const job = await client.query(
        "SELECT employer_id, title FROM jobs WHERE id = $1",
        [(changed.rows[0] as ApplicationRow).job_id]
      );
      if (job.rows[0]) {
        await insertNotification(client, {
          userId: String(job.rows[0].employer_id),
          type: "application_withdrawn",
          title: "Application withdrawn",
          body: `A worker withdrew from "${String(job.rows[0].title)}".`,
          jobId: (changed.rows[0] as ApplicationRow).job_id,
          applicationId
        });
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
}
