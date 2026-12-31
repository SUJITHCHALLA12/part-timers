import type { DbPool } from "../../db";
import { ApiError } from "../../errors";

export type ReportStatus = "open" | "reviewed" | "actioned" | "dismissed" | "closed";
export type ReviewStatus = "reviewed" | "actioned" | "dismissed";

export interface AdminReport {
  id: string;
  reporter_id: string;
  reported_user_id: string | null;
  job_id: string | null;
  application_id: string | null;
  reason: string;
  details: string | null;
  status: ReportStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface AdminReportsRepository {
  list(adminId: string, status: ReportStatus, limit: number): Promise<AdminReport[]>;
  review(
    adminId: string, reportId: string, status: ReviewStatus, note?: string
  ): Promise<AdminReport>;
}

const COLUMNS = `id, reporter_id, reported_user_id, job_id, application_id,
  reason, details, status, review_note, reviewed_by, reviewed_at, created_at`;

function toReport(row: Record<string, unknown>): AdminReport {
  const ts = (v: unknown) => v ? new Date(v as string).toISOString() : null;
  const id = (v: unknown) => v ? String(v) : null;
  return {
    id: String(row.id),
    reporter_id: String(row.reporter_id),
    reported_user_id: id(row.reported_user_id),
    job_id: id(row.job_id),
    application_id: id(row.application_id),
    reason: String(row.reason),
    details: row.details ? String(row.details) : null,
    status: String(row.status) as ReportStatus,
    review_note: row.review_note ? String(row.review_note) : null,
    reviewed_by: id(row.reviewed_by),
    reviewed_at: ts(row.reviewed_at),
    created_at: ts(row.created_at) as string
  };
}

export class PgAdminReportsRepository implements AdminReportsRepository {
  constructor(private pool: DbPool) {}

  // A deleted account keeps a valid token until expiry; it must not keep
  // admin access. Answer 404, the same as a non-admin, so nothing leaks.
  private async assertActiveAdmin(adminId: string): Promise<void> {
    const result = await this.pool.query(
      "SELECT 1 FROM users WHERE id = $1 AND deleted_at IS NULL", [adminId]);
    if (!result.rows[0]) {
      throw new ApiError(404, "NOT_FOUND", "Route not found");
    }
  }

  async list(adminId: string, status: ReportStatus, limit: number): Promise<AdminReport[]> {
    await this.assertActiveAdmin(adminId);
    const capped = Math.min(Math.max(limit, 1), 50);
    // Ids and report text only: no phone numbers or names in this queue.
    const result = await this.pool.query(
      `SELECT ${COLUMNS} FROM reports WHERE status = $1
       ORDER BY created_at ASC, id ASC LIMIT $2`,
      [status, capped]
    );
    return (result.rows as Array<Record<string, unknown>>).map(toReport);
  }

  async review(
    adminId: string, reportId: string, status: ReviewStatus, note?: string
  ): Promise<AdminReport> {
    await this.assertActiveAdmin(adminId);
    const result = await this.pool.query(
      `UPDATE reports
       SET status = $2, reviewed_by = $3, reviewed_at = now(),
           review_note = COALESCE($4, review_note)
       WHERE id = $1
       RETURNING ${COLUMNS}`,
      [reportId, status, adminId, note ?? null]
    );
    if (!result.rows[0]) {
      throw new ApiError(404, "REPORT_NOT_FOUND", "Report not found");
    }
    return toReport(result.rows[0] as Record<string, unknown>);
  }
}
