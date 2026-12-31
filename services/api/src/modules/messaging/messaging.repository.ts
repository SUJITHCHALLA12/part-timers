import { randomUUID } from "node:crypto";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";
import { insertNotification } from "../notifications/notifications.repository";

/**
 * Messaging opens only for a hired pair: 'hired' means the worker
 * accepted the offer, 'completed' is the same pair after the work.
 * Every earlier status is pre-hire and cannot message, mirroring the
 * contact-reveal rule in applications.
 */
export function canMessage(applicationStatus: string): boolean {
  return applicationStatus === "hired" || applicationStatus === "completed";
}

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]{2,}/;
// Indian mobile: optional +91 / 91 / 0 prefix, then 10 digits starting
// 6-9, digits optionally separated by space, dot or dash. Amounts,
// dates, times and 6-digit pincodes do not match.
const PHONE_RE = /(?:\+?91[\s.-]?|0)?[6-9](?:[\s.-]?\d){9}(?!\d)/;
const SPELLED_DIGITS = new Set([
  "zero", "one", "two", "three", "four", "five",
  "six", "seven", "eight", "nine", "oh"
]);

/** True when free text carries a phone number or email address. */
export function containsContactInfo(text: string): boolean {
  if (EMAIL_RE.test(text) || PHONE_RE.test(text)) return true;
  // Spelled-out numbers ("nine eight seven ...") of phone length.
  let run = 0;
  for (const word of text.toLowerCase().split(/[^a-z]+/)) {
    run = SPELLED_DIGITS.has(word) ? run + 1 : 0;
    if (run >= 10) return true;
  }
  return false;
}

export interface Conversation {
  id: string;
  application_id: string;
  job_id: string;
  job_title: string;
  application_status: string;
  other_user_id: string;
  other_name: string | null;
  last_message: { body: string; sender_id: string; created_at: string } | null;
  unread_count: number;
  created_at: string;
  last_message_at: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  mine: boolean;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface MessagePage {
  messages: Message[];
  next_cursor: string | null;
}

export interface MessagingRepository {
  listConversations(userId: string): Promise<Conversation[]>;
  openConversation(
    userId: string, applicationId: string
  ): Promise<{ conversation: Conversation; created: boolean }>;
  listMessages(
    userId: string, conversationId: string, limit: number, cursor: string | null
  ): Promise<MessagePage>;
  sendMessage(userId: string, conversationId: string, body: string): Promise<Message>;
  markRead(userId: string, conversationId: string): Promise<{ updated: number }>;
  unreadCount(userId: string): Promise<number>;
}

const notFound = () =>
  new ApiError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
const accountGone = () =>
  new ApiError(401, "UNAUTHORISED", "Sign in to continue");
const blockedError = () =>
  new ApiError(403, "BLOCKED", "Messaging is not available with this user");
const deletedOther = () =>
  new ApiError(409, "MESSAGING_NOT_AVAILABLE", "This account has been deleted");
const preHire = () =>
  new ApiError(403, "MESSAGING_NOT_AVAILABLE",
    "Messaging opens after the worker accepts an offer");
const contactInfo = () =>
  new ApiError(400, "CONTACT_DETAILS_NOT_ALLOWED",
    "Do not share phone numbers or email addresses in messages");

function assertSendable(body: string): string {
  const trimmed = body.trim();
  if (!trimmed || trimmed.length > 2000) {
    throw new ApiError(400, "VALIDATION_ERROR", "Message must be 1 to 2000 characters");
  }
  if (containsContactInfo(trimmed)) throw contactInfo();
  return trimmed;
}

interface Cursor { c: string; i: string }

function encodeCursor(message: { created_at: string; id: string }): string {
  return Buffer.from(JSON.stringify({ c: message.created_at, i: message.id }))
    .toString("base64url");
}

function decodeCursor(cursor: string | null): Cursor | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString()) as Cursor;
    if (typeof parsed.c !== "string" || typeof parsed.i !== "string" ||
        Number.isNaN(Date.parse(parsed.c))) throw new Error("bad cursor");
    return parsed;
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid cursor");
  }
}

type Row = Record<string, unknown>;

function toConversation(row: Row, userId: string): Conversation {
  const isWorker = String(row.worker_id) === userId;
  return {
    id: String(row.id),
    application_id: String(row.application_id),
    job_id: String(row.job_id),
    job_title: String(row.job_title),
    application_status: String(row.application_status),
    other_user_id: String(isWorker ? row.employer_id : row.worker_id),
    other_name: row.other_name ? String(row.other_name) : null,
    last_message: row.last_body ? {
      body: String(row.last_body),
      sender_id: String(row.last_sender_id),
      created_at: new Date(row.last_created_at as string).toISOString()
    } : null,
    unread_count: Number(row.unread_count ?? 0),
    created_at: new Date(row.created_at as string).toISOString(),
    last_message_at: row.last_message_at
      ? new Date(row.last_message_at as string).toISOString() : null
  };
}

function toMessage(row: Row, userId: string): Message {
  return {
    id: String(row.id),
    conversation_id: String(row.conversation_id),
    sender_id: String(row.sender_id),
    mine: String(row.sender_id) === userId,
    body: String(row.body),
    read_at: row.read_at ? new Date(row.read_at as string).toISOString() : null,
    created_at: new Date(row.created_at as string).toISOString()
  };
}

const CONVERSATION_SELECT = `
  SELECT c.id, c.application_id, c.job_id, c.worker_id, c.employer_id,
         c.created_at, c.last_message_at,
         j.title AS job_title, a.status AS application_status,
         other.display_name AS other_name,
         last.body AS last_body, last.sender_id AS last_sender_id,
         last.created_at AS last_created_at,
         (SELECT count(*)::int FROM messages m
           WHERE m.conversation_id = c.id AND m.sender_id <> $1
             AND m.read_at IS NULL) AS unread_count
  FROM conversations c
  JOIN applications a ON a.id = c.application_id
  JOIN jobs j ON j.id = c.job_id
  JOIN users other ON other.id =
    CASE WHEN c.worker_id = $1 THEN c.employer_id ELSE c.worker_id END
  LEFT JOIN LATERAL (
    SELECT body, sender_id, created_at FROM messages
    WHERE conversation_id = c.id
    ORDER BY created_at DESC, id DESC LIMIT 1
  ) last ON true`;

export class PgMessagingRepository implements MessagingRepository {
  constructor(private pool: DbPool) {}

  private async assertActive(
    query: DbPool["query"], userId: string
  ): Promise<void> {
    const user = await query(
      "SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL", [userId]);
    if (!user.rows[0]) throw accountGone();
  }

  private async assertNotBlocked(
    query: DbPool["query"], userId: string, otherId: string
  ): Promise<void> {
    const blocked = await query(
      `SELECT 1 FROM blocks
       WHERE (blocker_id = $1 AND blocked_id = $2)
          OR (blocker_id = $2 AND blocked_id = $1)`,
      [userId, otherId]);
    if (blocked.rows[0]) throw blockedError();
  }

  /** Party-scoped conversation row; non-parties see a plain 404. */
  private async partyRow(
    query: DbPool["query"], userId: string, conversationId: string
  ): Promise<Row> {
    const result = await query(
      `SELECT c.id, c.application_id, c.job_id, c.worker_id, c.employer_id,
              a.status AS application_status, j.title AS job_title,
              worker.deleted_at AS worker_deleted_at,
              employer.deleted_at AS employer_deleted_at
       FROM conversations c
       JOIN applications a ON a.id = c.application_id
       JOIN jobs j ON j.id = c.job_id
       JOIN users worker ON worker.id = c.worker_id
       JOIN users employer ON employer.id = c.employer_id
       WHERE c.id = $1 AND (c.worker_id = $2 OR c.employer_id = $2)`,
      [conversationId, userId]);
    if (!result.rows[0]) throw notFound();
    return result.rows[0] as Row;
  }

  async listConversations(userId: string): Promise<Conversation[]> {
    await this.assertActive(this.pool.query.bind(this.pool), userId);
    const result = await this.pool.query(
      `${CONVERSATION_SELECT}
       WHERE c.worker_id = $1 OR c.employer_id = $1
       ORDER BY c.last_message_at DESC NULLS LAST, c.created_at DESC, c.id DESC
       LIMIT 100`,
      [userId]);
    return (result.rows as Row[]).map((row) => toConversation(row, userId));
  }

  async openConversation(
    userId: string, applicationId: string
  ): Promise<{ conversation: Conversation; created: boolean }> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.assertActive(client.query.bind(client), userId);
      const result = await client.query(
        `SELECT a.job_id, a.worker_id, a.status, j.employer_id, j.title AS job_title,
                worker.deleted_at AS worker_deleted_at,
                employer.deleted_at AS employer_deleted_at
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         JOIN users worker ON worker.id = a.worker_id
         JOIN users employer ON employer.id = j.employer_id
         WHERE a.id = $1`,
        [applicationId]);
      const row = result.rows[0] as Row | undefined;
      if (!row) {
        throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
      }
      const workerId = String(row.worker_id);
      const employerId = String(row.employer_id);
      if (userId !== workerId && userId !== employerId) {
        throw new ApiError(403, "MESSAGING_FORBIDDEN", "You are not part of this hire");
      }
      if (!canMessage(String(row.status))) throw preHire();
      const otherDeleted = userId === workerId
        ? row.employer_deleted_at : row.worker_deleted_at;
      if (otherDeleted) throw deletedOther();
      const otherId = userId === workerId ? employerId : workerId;
      await this.assertNotBlocked(client.query.bind(client), userId, otherId);

      const inserted = await client.query(
        `INSERT INTO conversations (application_id, job_id, worker_id, employer_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (application_id) DO NOTHING
         RETURNING id`,
        [applicationId, String(row.job_id), workerId, employerId]);
      const created = Boolean(inserted.rows[0]);
      const listed = await client.query(
        `${CONVERSATION_SELECT} WHERE c.application_id = $2`,
        [userId, applicationId]);
      await client.query("COMMIT");
      return {
        conversation: toConversation(listed.rows[0] as Row, userId),
        created
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listMessages(
    userId: string, conversationId: string, limit: number, cursor: string | null
  ): Promise<MessagePage> {
    await this.assertActive(this.pool.query.bind(this.pool), userId);
    await this.partyRow(this.pool.query.bind(this.pool), userId, conversationId);
    const capped = Math.min(Math.max(limit, 1), 50);
    const before = decodeCursor(cursor);
    const result = await this.pool.query(
      `SELECT id, conversation_id, sender_id, body, read_at, created_at
       FROM messages
       WHERE conversation_id = $1
         AND ($2::timestamptz IS NULL OR (created_at, id) < ($2, $3::uuid))
       ORDER BY created_at DESC, id DESC
       LIMIT $4`,
      [conversationId, before?.c ?? null, before?.i ?? null, capped + 1]);
    const rows = (result.rows as Row[]).map((row) => toMessage(row, userId));
    const hasMore = rows.length > capped;
    const page = hasMore ? rows.slice(0, capped) : rows;
    return {
      // Oldest first within the page, newest page first overall.
      messages: [...page].reverse(),
      next_cursor: hasMore && page.length > 0
        ? encodeCursor(page[page.length - 1]) : null
    };
  }

  async sendMessage(
    userId: string, conversationId: string, body: string
  ): Promise<Message> {
    const text = assertSendable(body);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.assertActive(client.query.bind(client), userId);
      const row = await this.partyRow(
        client.query.bind(client), userId, conversationId);
      if (!canMessage(String(row.application_status))) throw preHire();
      const workerId = String(row.worker_id);
      const otherId = userId === workerId
        ? String(row.employer_id) : workerId;
      const otherDeleted = userId === workerId
        ? row.employer_deleted_at : row.worker_deleted_at;
      if (otherDeleted) throw deletedOther();
      await this.assertNotBlocked(client.query.bind(client), userId, otherId);

      const inserted = await client.query(
        `INSERT INTO messages (conversation_id, sender_id, body)
         VALUES ($1, $2, $3)
         RETURNING id, conversation_id, sender_id, body, read_at, created_at`,
        [conversationId, userId, text]);
      await client.query(
        "UPDATE conversations SET last_message_at = now() WHERE id = $1",
        [conversationId]);
      // Generic notice only; the message text stays in the thread.
      await insertNotification(client, {
        userId: otherId,
        type: "message_received",
        title: "New message",
        body: `You have a new message about ${String(row.job_title)}.`,
        jobId: String(row.job_id),
        applicationId: String(row.application_id)
      });
      await client.query("COMMIT");
      return toMessage(inserted.rows[0] as Row, userId);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async markRead(
    userId: string, conversationId: string
  ): Promise<{ updated: number }> {
    await this.assertActive(this.pool.query.bind(this.pool), userId);
    await this.partyRow(this.pool.query.bind(this.pool), userId, conversationId);
    const result = await this.pool.query(
      `UPDATE messages SET read_at = now()
       WHERE conversation_id = $1 AND sender_id <> $2 AND read_at IS NULL`,
      [conversationId, userId]);
    return { updated: result.rowCount ?? 0 };
  }

  async unreadCount(userId: string): Promise<number> {
    await this.assertActive(this.pool.query.bind(this.pool), userId);
    const result = await this.pool.query(
      `SELECT count(*)::int AS count FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       WHERE (c.worker_id = $1 OR c.employer_id = $1)
         AND m.sender_id <> $1 AND m.read_at IS NULL`,
      [userId]);
    return Number((result.rows[0] as { count: number }).count);
  }
}

/** In-memory twin for route tests, mirroring the Postgres guards. */
export class MemoryMessagingRepository implements MessagingRepository {
  /** Test hooks: seed hires, blocks and deleted accounts directly. */
  applications = new Map<string, {
    job_id: string; job_title: string; worker_id: string;
    employer_id: string; status: string;
  }>();
  blocks = new Set<string>(); // "blockerId:blockedId"
  deletedUserIds = new Set<string>();
  notifications: Array<{ user_id: string; type: string }> = [];
  private conversations = new Map<string, Conversation & {
    worker_id: string; employer_id: string;
  }>();
  private messages: Message[] = [];

  private assertActive(userId: string): void {
    if (this.deletedUserIds.has(userId)) throw accountGone();
  }

  private assertNotBlocked(userId: string, otherId: string): void {
    if (this.blocks.has(`${userId}:${otherId}`) ||
        this.blocks.has(`${otherId}:${userId}`)) throw blockedError();
  }

  private party(userId: string, conversationId: string) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation ||
        (conversation.worker_id !== userId &&
         conversation.employer_id !== userId)) throw notFound();
    return conversation;
  }

  private refresh(conversation: Conversation & { worker_id: string }): void {
    const own = this.messages.filter(
      (m) => m.conversation_id === conversation.id);
    const last = own[own.length - 1];
    conversation.last_message = last
      ? { body: last.body, sender_id: last.sender_id, created_at: last.created_at }
      : null;
    conversation.last_message_at = last?.created_at ?? null;
  }

  async listConversations(userId: string): Promise<Conversation[]> {
    this.assertActive(userId);
    return [...this.conversations.values()]
      .filter((c) => c.worker_id === userId || c.employer_id === userId)
      .map((c) => ({
        id: c.id, application_id: c.application_id, job_id: c.job_id,
        job_title: c.job_title, application_status: c.application_status,
        other_user_id: c.worker_id === userId ? c.employer_id : c.worker_id,
        other_name: c.other_name, last_message: c.last_message,
        unread_count: this.messages.filter((m) =>
          m.conversation_id === c.id && m.sender_id !== userId && !m.read_at).length,
        created_at: c.created_at, last_message_at: c.last_message_at
      }));
  }

  async openConversation(userId: string, applicationId: string) {
    this.assertActive(userId);
    const application = this.applications.get(applicationId);
    if (!application) {
      throw new ApiError(404, "APPLICATION_NOT_FOUND", "Application not found");
    }
    if (userId !== application.worker_id && userId !== application.employer_id) {
      throw new ApiError(403, "MESSAGING_FORBIDDEN", "You are not part of this hire");
    }
    if (!canMessage(application.status)) throw preHire();
    const otherId = userId === application.worker_id
      ? application.employer_id : application.worker_id;
    if (this.deletedUserIds.has(otherId)) throw deletedOther();
    this.assertNotBlocked(userId, otherId);
    const existing = [...this.conversations.values()]
      .find((c) => c.application_id === applicationId);
    if (existing) {
      const [conversation] = await this.listConversations(userId)
        .then((all) => all.filter((c) => c.id === existing.id));
      return { conversation, created: false };
    }
    const conversation = {
      id: randomUUID(), application_id: applicationId,
      job_id: application.job_id, job_title: application.job_title,
      application_status: application.status,
      worker_id: application.worker_id, employer_id: application.employer_id,
      other_user_id: otherId, other_name: null, last_message: null,
      unread_count: 0, created_at: new Date().toISOString(),
      last_message_at: null
    };
    this.conversations.set(conversation.id, conversation);
    const [publicConversation] = (await this.listConversations(userId))
      .filter((c) => c.id === conversation.id);
    return { conversation: publicConversation, created: true };
  }

  async listMessages(
    userId: string, conversationId: string, limit: number, cursor: string | null
  ): Promise<MessagePage> {
    this.assertActive(userId);
    this.party(userId, conversationId);
    const capped = Math.min(Math.max(limit, 1), 50);
    const before = decodeCursor(cursor);
    const all = this.messages
      .filter((m) => m.conversation_id === conversationId)
      .filter((m) => !before ||
        m.created_at < before.c ||
        (m.created_at === before.c && m.id < before.i))
      .sort((a, b) => b.created_at.localeCompare(a.created_at) ||
        b.id.localeCompare(a.id));
    const page = all.slice(0, capped);
    return {
      messages: [...page].reverse()
        .map((m) => ({ ...m, mine: m.sender_id === userId })),
      next_cursor: all.length > capped && page.length > 0
        ? encodeCursor(page[page.length - 1]) : null
    };
  }

  async sendMessage(
    userId: string, conversationId: string, body: string
  ): Promise<Message> {
    const text = assertSendable(body);
    this.assertActive(userId);
    const conversation = this.party(userId, conversationId);
    const application = this.applications.get(conversation.application_id);
    if (!application || !canMessage(application.status)) throw preHire();
    const otherId = userId === conversation.worker_id
      ? conversation.employer_id : conversation.worker_id;
    if (this.deletedUserIds.has(otherId)) throw deletedOther();
    this.assertNotBlocked(userId, otherId);
    const message: Message = {
      id: randomUUID(), conversation_id: conversationId, sender_id: userId,
      mine: true, body: text, read_at: null,
      created_at: new Date().toISOString()
    };
    this.messages.push(message);
    this.refresh(conversation);
    this.notifications.push({ user_id: otherId, type: "message_received" });
    return { ...message };
  }

  async markRead(userId: string, conversationId: string) {
    this.assertActive(userId);
    this.party(userId, conversationId);
    let updated = 0;
    for (const message of this.messages) {
      if (message.conversation_id === conversationId &&
          message.sender_id !== userId && !message.read_at) {
        message.read_at = new Date().toISOString();
        updated += 1;
      }
    }
    return { updated };
  }

  async unreadCount(userId: string): Promise<number> {
    this.assertActive(userId);
    return this.messages.filter((m) => {
      const conversation = this.conversations.get(m.conversation_id);
      return conversation &&
        (conversation.worker_id === userId ||
         conversation.employer_id === userId) &&
        m.sender_id !== userId && !m.read_at;
    }).length;
  }
}
