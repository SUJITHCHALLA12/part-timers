import type { PoolClient } from "pg";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";

/**
 * Certificate badges: optional, self-reported profile badges holding
 * name, issuer and year only. No file upload, no government ID, no
 * credential number is accepted or stored. `verified` defaults to
 * false, is never accepted from a client, and is only set by ops
 * directly in the database; editing a badge resets it to false so a
 * verified badge cannot be swapped for a different claim. Clients
 * must label unverified badges as unverified (verification_label).
 */

export const MAX_CERTIFICATES = 10;

export interface CertificateBadge {
  id: string;
  name: string;
  issuer: string;
  year: number;
  verified: boolean;
  verification_label: "verified" | "unverified";
  created_at: string;
  updated_at: string;
}

export interface CertificateInput {
  name: string;
  issuer: string;
  year: number;
}

export type CertificatePatch = Partial<CertificateInput>;

export interface CertificatesRepository {
  list(userId: string): Promise<CertificateBadge[]>;
  create(userId: string, input: CertificateInput): Promise<CertificateBadge>;
  update(
    userId: string, id: string, patch: CertificatePatch
  ): Promise<CertificateBadge>;
  remove(userId: string, id: string): Promise<{ deleted: true }>;
}

const accountGone = () =>
  new ApiError(401, "UNAUTHORISED", "Sign in to continue");
const notFound = () =>
  new ApiError(404, "CERTIFICATE_NOT_FOUND", "Certificate not found");
const duplicate = () =>
  new ApiError(409, "CERTIFICATE_DUPLICATE",
    "You already have this certificate on your profile");

const COLS = "id, name, issuer, year, verified, created_at, updated_at";

export function certificateFromRow(r: Record<string, unknown>): CertificateBadge {
  const verified = Boolean(r.verified);
  return {
    id: String(r.id),
    name: String(r.name),
    issuer: String(r.issuer),
    year: Number(r.year),
    verified,
    verification_label: verified ? "verified" : "unverified",
    created_at: new Date(r.created_at as string).toISOString(),
    updated_at: new Date(r.updated_at as string).toISOString()
  };
}

/** Badges for a worker profile payload, newest year first. */
export async function selectCertificates(
  pool: DbPool, userId: string
): Promise<CertificateBadge[]> {
  const result = await pool.query(
    `SELECT ${COLS} FROM worker_certificates
     WHERE user_id = $1
     ORDER BY year DESC, created_at DESC, id DESC
     LIMIT ${MAX_CERTIFICATES}`,
    [userId]
  );
  return (result.rows as Array<Record<string, unknown>>).map(certificateFromRow);
}

const isUniqueViolation = (error: unknown): boolean =>
  (error as { code?: string })?.code === "23505";

export class PgCertificatesRepository implements CertificatesRepository {
  constructor(private pool: DbPool) {}

  /** Locks the user row (serialising this user's badge writes, so
   *  the cap cannot be raced) and rejects deleted accounts, so a
   *  still-valid token cannot recreate data after account deletion. */
  private async lockActiveUser(client: PoolClient, userId: string): Promise<void> {
    const user = await client.query(
      "SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [userId]);
    if (!user.rows[0]) throw accountGone();
  }

  async list(userId: string): Promise<CertificateBadge[]> {
    const user = await this.pool.query(
      "SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL", [userId]);
    if (!user.rows[0]) throw accountGone();
    return selectCertificates(this.pool, userId);
  }

  async create(userId: string, input: CertificateInput): Promise<CertificateBadge> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.lockActiveUser(client, userId);
      const count = await client.query(
        "SELECT COUNT(*)::int AS n FROM worker_certificates WHERE user_id = $1",
        [userId]);
      if (Number((count.rows[0] as { n: unknown }).n) >= MAX_CERTIFICATES) {
        throw new ApiError(409, "CERTIFICATE_LIMIT",
          `You can add up to ${MAX_CERTIFICATES} certificates`);
      }
      const inserted = await client.query(
        `INSERT INTO worker_certificates (user_id, name, issuer, year)
         VALUES ($1, $2, $3, $4) RETURNING ${COLS}`,
        [userId, input.name, input.issuer, input.year]);
      await client.query("COMMIT");
      return certificateFromRow(inserted.rows[0] as Record<string, unknown>);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (isUniqueViolation(error)) throw duplicate();
      throw error;
    } finally {
      client.release();
    }
  }

  async update(
    userId: string, id: string, patch: CertificatePatch
  ): Promise<CertificateBadge> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.lockActiveUser(client, userId);
      // Own badges only; someone else's id is a plain 404. Editing
      // resets verified: the checked claim no longer matches.
      const updated = await client.query(
        `UPDATE worker_certificates
         SET name = COALESCE($3, name), issuer = COALESCE($4, issuer),
             year = COALESCE($5, year), verified = false, updated_at = now()
         WHERE id = $1 AND user_id = $2 RETURNING ${COLS}`,
        [id, userId, patch.name ?? null, patch.issuer ?? null,
          patch.year ?? null]);
      if (!updated.rows[0]) throw notFound();
      await client.query("COMMIT");
      return certificateFromRow(updated.rows[0] as Record<string, unknown>);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (isUniqueViolation(error)) throw duplicate();
      throw error;
    } finally {
      client.release();
    }
  }

  async remove(userId: string, id: string): Promise<{ deleted: true }> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.lockActiveUser(client, userId);
      const deleted = await client.query(
        `DELETE FROM worker_certificates
         WHERE id = $1 AND user_id = $2 RETURNING id`,
        [id, userId]);
      if (!deleted.rows[0]) throw notFound();
      await client.query("COMMIT");
      return { deleted: true };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
