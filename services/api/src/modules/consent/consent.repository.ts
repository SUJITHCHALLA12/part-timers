import type { DbPool } from "../../db";
import { ApiError } from "../../errors";

/**
 * Consent versioning for the existing terms, privacy and safety
 * pages and the existing profile safety declaration. This module
 * stores no legal text of its own: it records the version string a
 * user accepted and when, so a version bump can re-prompt everyone
 * who accepted an older one. To bump, seed the new version in a
 * migration and update CURRENT_CONSENT_VERSION to match; accepting
 * any other (stale or unknown) version is rejected.
 */
export const CURRENT_CONSENT_VERSION = "2026-12-31";

/** Existing pages this consent refers to; clients link, not copy. */
export const CONSENT_REFERENCE = ["/terms", "/privacy", "/safety"] as const;

export interface ConsentStatus {
  current_version: string;
  reference: readonly string[];
  accepted: boolean;
  accepted_at: string | null;
  needs_acceptance: boolean;
}

export interface ConsentRepository {
  status(userId: string): Promise<ConsentStatus>;
  /** Idempotent: re-accepting keeps the first accepted_at. */
  accept(userId: string, version: string): Promise<{
    status: ConsentStatus;
    created: boolean;
  }>;
}

const accountGone = () =>
  new ApiError(401, "UNAUTHORISED", "Sign in to continue");

function toStatus(acceptedAt: unknown): ConsentStatus {
  const accepted = acceptedAt != null;
  return {
    current_version: CURRENT_CONSENT_VERSION,
    reference: CONSENT_REFERENCE,
    accepted,
    accepted_at: accepted
      ? new Date(acceptedAt as string).toISOString() : null,
    needs_acceptance: !accepted
  };
}

export class PgConsentRepository implements ConsentRepository {
  constructor(private pool: DbPool) {}

  async status(userId: string): Promise<ConsentStatus> {
    // Deleted accounts get 401 even with a still-valid token, the
    // same guard as the payment-details writes.
    const result = await this.pool.query(
      `SELECT c.accepted_at
       FROM users u
       LEFT JOIN user_consents c
         ON c.user_id = u.id AND c.version = $2
       WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [userId, CURRENT_CONSENT_VERSION]
    );
    if (!result.rows[0]) throw accountGone();
    return toStatus(
      (result.rows[0] as { accepted_at: unknown }).accepted_at);
  }

  async accept(userId: string, version: string): Promise<{
    status: ConsentStatus;
    created: boolean;
  }> {
    if (version !== CURRENT_CONSENT_VERSION) {
      throw new ApiError(409, "CONSENT_VERSION_STALE",
        "This consent version is out of date; fetch the current " +
        "version and accept that one");
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Lock the user row so a concurrent account deletion cannot
      // interleave with recording consent for a deleted account.
      const user = await client.query(
        "SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
        [userId]);
      if (!user.rows[0]) throw accountGone();
      const inserted = await client.query(
        `INSERT INTO user_consents (user_id, version)
         VALUES ($1, $2)
         ON CONFLICT (user_id, version) DO NOTHING
         RETURNING accepted_at`,
        [userId, version]);
      let acceptedAt: unknown;
      let created = false;
      if (inserted.rows[0]) {
        acceptedAt = (inserted.rows[0] as { accepted_at: unknown })
          .accepted_at;
        created = true;
      } else {
        const existing = await client.query(
          `SELECT accepted_at FROM user_consents
           WHERE user_id = $1 AND version = $2`,
          [userId, version]);
        acceptedAt = (existing.rows[0] as { accepted_at: unknown })
          .accepted_at;
      }
      await client.query("COMMIT");
      return { status: toStatus(acceptedAt), created };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
