import type { PoolClient } from "pg";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";

export type NotificationType =
  | "application_received" | "application_shortlisted" | "offer_received"
  | "application_rejected" | "offer_accepted" | "offer_declined"
  | "application_withdrawn" | "message_received";

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  job_id: string | null;
  application_id: string | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationsRepository {
  list(userId: string, limit: number): Promise<Notification[]>;
  unreadCount(userId: string): Promise<number>;
  markRead(userId: string, notificationId: string): Promise<Notification>;
  markAllRead(userId: string): Promise<{ updated: number }>;
}

/** Insert inside the caller's transaction so state + notice commit together. */
export async function insertNotification(
  client: PoolClient,
  input: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    jobId?: string;
    applicationId?: string;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO notifications (user_id, type, title, body, job_id, application_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [input.userId, input.type, input.title, input.body,
     input.jobId ?? null, input.applicationId ?? null]
  );
}

function toNotification(row: Record<string, unknown>): Notification {
  return {
    id: String(row.id),
    type: String(row.type) as NotificationType,
    title: String(row.title),
    body: String(row.body),
    job_id: row.job_id ? String(row.job_id) : null,
    application_id: row.application_id ? String(row.application_id) : null,
    read_at: row.read_at ? new Date(row.read_at as string).toISOString() : null,
    created_at: new Date(row.created_at as string).toISOString()
  };
}

export class PgNotificationsRepository implements NotificationsRepository {
  constructor(private pool: DbPool) {}

  async list(userId: string, limit: number): Promise<Notification[]> {
    const capped = Math.min(Math.max(limit, 1), 50);
    const result = await this.pool.query(
      `SELECT id, type, title, body, job_id, application_id, read_at, created_at
       FROM notifications WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT $2`,
      [userId, capped]
    );
    return (result.rows as Array<Record<string, unknown>>).map(toNotification);
  }

  async unreadCount(userId: string): Promise<number> {
    const result = await this.pool.query(
      "SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL",
      [userId]
    );
    return Number((result.rows[0] as { count: number }).count);
  }

  async markRead(userId: string, notificationId: string): Promise<Notification> {
    const result = await this.pool.query(
      `UPDATE notifications SET read_at = COALESCE(read_at, now())
       WHERE id = $1 AND user_id = $2
       RETURNING id, type, title, body, job_id, application_id, read_at, created_at`,
      [notificationId, userId]
    );
    if (!result.rows[0]) {
      throw new ApiError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
    }
    return toNotification(result.rows[0] as Record<string, unknown>);
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.pool.query(
      "UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL",
      [userId]
    );
    return { updated: result.rowCount ?? 0 };
  }
}
