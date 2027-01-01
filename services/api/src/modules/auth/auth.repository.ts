import { randomUUID, timingSafeEqual } from "node:crypto";
import type { DbPool } from "../../db";

export type Role = "worker" | "employer" | "both";

export interface AuthUser {
  id: string;
  role: Role;
  displayName: string | null;
  area: string | null;
}

export interface OtpChallenge {
  id: string;
  phoneHash: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
}

export interface OtpSendLimits {
  now: Date;
  cooldownSeconds: number;
  maxPerPhoneHour: number;
  maxPerPhoneDay: number;
  maxPerIpHour: number;
}

export type ReserveOtpResult =
  | { status: "reserved"; challenge: OtpChallenge }
  | { status: "cooldown" }
  | { status: "capped" };

export type RotateRefreshResult =
  | { status: "rotated"; user: AuthUser }
  | { status: "invalid" }
  | { status: "reused" };

export interface AuthRepository {
  /**
   * Atomically check cooldown + send caps and insert the challenge, so
   * parallel requests cannot slip past the caps. The reservation counts
   * against the caps while the send is in flight; delete it if the send
   * fails so a failed send does not consume quota.
   */
  reserveOtpChallenge(input: {
    phoneHash: string; codeHash: string; ipHash: string | null;
    maxAttempts: number; expiresAt: Date;
  }, limits: OtpSendLimits): Promise<ReserveOtpResult>;
  /** Remove an unconsumed reservation (send failed); quota is restored. */
  deleteOtpChallenge(id: string): Promise<void>;
  latestOtpChallenge(phoneHash: string): Promise<OtpChallenge | null>;
  /**
   * Atomically verify one attempt against the latest challenge: a wrong
   * code increments attempts (capped), the right code consumes it.
   * Exactly one parallel caller can consume a given code.
   */
  attemptOtpVerify(input: {
    id: string; codeHash: string; now: Date;
  }): Promise<"consumed" | "invalid">;
  upsertUserByPhone(phoneE164: string): Promise<AuthUser>;
  getUserById(id: string): Promise<AuthUser | null>;
  createRefreshToken(input: {
    userId: string; tokenHash: string; familyId: string; expiresAt: Date;
  }): Promise<RefreshTokenRecord>;
  findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null>;
  /**
   * Atomically rotate a refresh token: exactly one parallel caller wins;
   * a loser (or any later replay of the old token) is reuse and revokes
   * the whole family.
   */
  rotateRefreshToken(input: {
    tokenHash: string;
    replacement: { tokenHash: string; expiresAt: Date };
    now: Date;
  }): Promise<RotateRefreshResult>;
  revokeRefreshToken(id: string, replacedById?: string): Promise<void>;
  revokeRefreshFamily(familyId: string): Promise<void>;
  /**
   * Delete the account: scrub personal data, close open jobs, withdraw
   * active applications, revoke sessions and sign-in methods. History
   * rows stay, anonymised, because other users' records reference
   * them. Returns false if the account was already deleted.
   */
  deleteAccount(userId: string): Promise<boolean>;
}

interface ChallengeRow {
  id: string; phone_hash: string; code_hash: string; attempts: number;
  max_attempts: number; expires_at: Date; consumed_at: Date | null; created_at: Date;
}

function toChallenge(row: ChallengeRow): OtpChallenge {
  return {
    id: row.id, phoneHash: row.phone_hash, codeHash: row.code_hash,
    attempts: row.attempts, maxAttempts: row.max_attempts,
    expiresAt: new Date(row.expires_at),
    consumedAt: row.consumed_at ? new Date(row.consumed_at) : null,
    createdAt: new Date(row.created_at)
  };
}

interface UserRow { id: string; role: Role; display_name: string | null; area: string | null }
function toUser(row: UserRow): AuthUser {
  return { id: row.id, role: row.role, displayName: row.display_name, area: row.area };
}

interface RefreshRow {
  id: string; user_id: string; family_id: string; expires_at: Date;
  revoked_at: Date | null; replaced_by_id: string | null;
}
function toRefresh(row: RefreshRow): RefreshTokenRecord {
  return {
    id: row.id, userId: row.user_id, familyId: row.family_id,
    expiresAt: new Date(row.expires_at),
    revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    replacedById: row.replaced_by_id
  };
}

function codeHashesEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export class PgAuthRepository implements AuthRepository {
  constructor(private pool: DbPool) {}

  async reserveOtpChallenge(input: {
    phoneHash: string; codeHash: string; ipHash: string | null;
    maxAttempts: number; expiresAt: Date;
  }, limits: OtpSendLimits): Promise<ReserveOtpResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Serialise reservations per phone and per IP so the cap checks
      // and the insert are one atomic step across instances.
      const lockKeys = [`otp:phone:${input.phoneHash}`];
      if (input.ipHash) lockKeys.push(`otp:ip:${input.ipHash}`);
      for (const key of lockKeys.sort()) {
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [key]);
      }
      const latest = await client.query(
        `SELECT consumed_at, created_at FROM otp_challenges
         WHERE phone_hash = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
        [input.phoneHash]);
      const row = latest.rows[0] as
        { consumed_at: Date | null; created_at: Date } | undefined;
      if (row && !row.consumed_at &&
          limits.now.getTime() - new Date(row.created_at).getTime() <
            limits.cooldownSeconds * 1000) {
        await client.query("ROLLBACK");
        return { status: "cooldown" };
      }
      const hourAgo = new Date(limits.now.getTime() - 60 * 60 * 1000);
      const dayAgo = new Date(limits.now.getTime() - 24 * 60 * 60 * 1000);
      const counts = await client.query(
        `SELECT
           count(*) FILTER (WHERE phone_hash = $1 AND created_at >= $3)::int AS phone_hour,
           count(*) FILTER (WHERE phone_hash = $1 AND created_at >= $4)::int AS phone_day,
           count(*) FILTER (WHERE $2::text IS NOT NULL AND ip_hash = $2
                            AND created_at >= $3)::int AS ip_hour
         FROM otp_challenges
         WHERE (phone_hash = $1 OR ($2::text IS NOT NULL AND ip_hash = $2))
           AND created_at >= $4`,
        [input.phoneHash, input.ipHash, hourAgo, dayAgo]);
      const c = counts.rows[0] as
        { phone_hour: number; phone_day: number; ip_hour: number };
      if (c.phone_hour >= limits.maxPerPhoneHour ||
          c.phone_day >= limits.maxPerPhoneDay ||
          (input.ipHash && c.ip_hour >= limits.maxPerIpHour)) {
        await client.query("ROLLBACK");
        return { status: "capped" };
      }
      const res = await client.query(
        `INSERT INTO otp_challenges
           (phone_hash, code_hash, ip_hash, max_attempts, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [input.phoneHash, input.codeHash, input.ipHash, input.maxAttempts,
         input.expiresAt, limits.now]);
      await client.query("COMMIT");
      return { status: "reserved", challenge: toChallenge(res.rows[0] as ChallengeRow) };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteOtpChallenge(id: string): Promise<void> {
    await this.pool.query(
      "DELETE FROM otp_challenges WHERE id = $1 AND consumed_at IS NULL", [id]);
  }

  async latestOtpChallenge(phoneHash: string): Promise<OtpChallenge | null> {
    const res = await this.pool.query(
      `SELECT * FROM otp_challenges WHERE phone_hash = $1
       ORDER BY created_at DESC, id DESC LIMIT 1`, [phoneHash]);
    return res.rows[0] ? toChallenge(res.rows[0] as ChallengeRow) : null;
  }

  async attemptOtpVerify(input: {
    id: string; codeHash: string; now: Date;
  }): Promise<"consumed" | "invalid"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        "SELECT * FROM otp_challenges WHERE id = $1 FOR UPDATE", [input.id]);
      const row = res.rows[0] as ChallengeRow | undefined;
      if (!row || row.consumed_at) {
        await client.query("ROLLBACK");
        return "invalid";
      }
      // A newer challenge supersedes this one.
      const latest = await client.query(
        `SELECT id FROM otp_challenges WHERE phone_hash = $1
         ORDER BY created_at DESC, id DESC LIMIT 1`, [row.phone_hash]);
      if ((latest.rows[0] as { id: string }).id !== row.id ||
          new Date(row.expires_at) <= input.now ||
          row.attempts >= row.max_attempts) {
        await client.query("ROLLBACK");
        return "invalid";
      }
      if (!codeHashesEqual(row.code_hash, input.codeHash)) {
        await client.query(
          "UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1",
          [row.id]);
        await client.query("COMMIT");
        return "invalid";
      }
      await client.query(
        "UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1",
        [row.id, input.now]);
      await client.query("COMMIT");
      return "consumed";
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async upsertUserByPhone(phoneE164: string): Promise<AuthUser> {
    const res = await this.pool.query(
      `INSERT INTO users (phone_e164) VALUES ($1)
       ON CONFLICT (phone_e164) DO UPDATE SET updated_at = now()
       RETURNING id, role, display_name, area`, [phoneE164]);
    return toUser(res.rows[0] as UserRow);
  }

  async getUserById(id: string): Promise<AuthUser | null> {
    const res = await this.pool.query(
      `SELECT id, role, display_name, area FROM users
       WHERE id = $1 AND deleted_at IS NULL`, [id]);
    return res.rows[0] ? toUser(res.rows[0] as UserRow) : null;
  }

  async createRefreshToken(input: {
    userId: string; tokenHash: string; familyId: string; expiresAt: Date;
  }): Promise<RefreshTokenRecord> {
    const res = await this.pool.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [input.userId, input.tokenHash, input.familyId, input.expiresAt]);
    return toRefresh(res.rows[0] as RefreshRow);
  }

  async findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const res = await this.pool.query(
      "SELECT * FROM refresh_tokens WHERE token_hash = $1", [tokenHash]);
    return res.rows[0] ? toRefresh(res.rows[0] as RefreshRow) : null;
  }

  async rotateRefreshToken(input: {
    tokenHash: string;
    replacement: { tokenHash: string; expiresAt: Date };
    now: Date;
  }): Promise<RotateRefreshResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        "SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE",
        [input.tokenHash]);
      const row = res.rows[0] as RefreshRow | undefined;
      if (!row) {
        await client.query("ROLLBACK");
        return { status: "invalid" };
      }
      if (row.revoked_at) {
        // Rotated/revoked token presented again: theft, kill the family.
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, $2)
           WHERE family_id = $1`, [row.family_id, input.now]);
        await client.query("COMMIT");
        return { status: "reused" };
      }
      if (new Date(row.expires_at) <= input.now) {
        await client.query("ROLLBACK");
        return { status: "invalid" };
      }
      const userRes = await client.query(
        `SELECT id, role, display_name, area FROM users
         WHERE id = $1 AND deleted_at IS NULL`, [row.user_id]);
      if (!userRes.rows[0]) {
        await client.query("ROLLBACK");
        return { status: "invalid" };
      }
      const replacement = await client.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [row.user_id, input.replacement.tokenHash, row.family_id,
         input.replacement.expiresAt]);
      await client.query(
        `UPDATE refresh_tokens
         SET revoked_at = $3, replaced_by_id = $2, last_used_at = $3
         WHERE id = $1 AND revoked_at IS NULL`,
        [row.id, (replacement.rows[0] as { id: string }).id, input.now]);
      await client.query("COMMIT");
      return { status: "rotated", user: toUser(userRes.rows[0] as UserRow) };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async revokeRefreshToken(id: string, replacedById?: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens
       SET revoked_at = now(), replaced_by_id = $2, last_used_at = now()
       WHERE id = $1 AND revoked_at IS NULL`, [id, replacedById ?? null]);
  }

  async revokeRefreshFamily(familyId: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now())
       WHERE family_id = $1`, [familyId]);
  }

  async deleteAccount(userId: string): Promise<boolean> {
    const client = await this.pool.connect();
    let inTransaction = false;
    try {
      await client.query("BEGIN");
      inTransaction = true;
      const locked = await client.query(
        "SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
        [userId]
      );
      if (!locked.rows[0]) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return false;
      }
      await client.query(
        "UPDATE jobs SET status = 'closed', deleted_at = now(), updated_at = now() WHERE employer_id = $1 AND status = 'open' AND deleted_at IS NULL",
        [userId]
      );
      await client.query(
        "UPDATE applications SET status = 'withdrawn', updated_at = now() WHERE worker_id = $1 AND status IN ('applied', 'shortlisted', 'offered')",
        [userId]
      );
      await client.query(
        "UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
        [userId]
      );
      await client.query("DELETE FROM webauthn_credentials WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM user_totp WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM totp_recovery_codes WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM email_otp_challenges WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM profile_photos WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM payout_methods WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM employer_billing_profiles WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM worker_profiles WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM employer_profiles WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM availability WHERE user_id = $1", [userId]);
      await client.query("DELETE FROM blocks WHERE blocker_id = $1 OR blocked_id = $1", [userId]);
      // Scrub the user row and free the phone number: signing up again
      // with the same number creates a fresh account, never resurrects
      // this one. Reports are retained as moderation evidence.
      await client.query(
        `UPDATE users SET
           phone_e164 = 'deleted:' || id::text,
           display_name = NULL, area = NULL, location = NULL,
           rating_avg = NULL, rating_count = 0,
           preferred_language = NULL, adult_confirmed_at = NULL,
           first_name = NULL, last_name = NULL, date_of_birth = NULL,
           qualification = NULL, "current_role" = NULL, email = NULL,
           email_verified_at = NULL, onboarding_completed_at = NULL,
           tour_completed_at = NULL,
           employer_verified_at = NULL,
           deleted_at = now(), updated_at = now()
         WHERE id = $1`,
        [userId]
      );
      await client.query("COMMIT");
      inTransaction = false;
      return true;
    } catch (error) {
      if (inTransaction) await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

export class MemoryAuthRepository implements AuthRepository {
  challenges: Array<OtpChallenge & { ipHash: string | null }> = [];
  users = new Map<string, AuthUser & { phoneE164: string }>();
  refreshTokens = new Map<string, RefreshTokenRecord & { tokenHash: string }>();

  // The in-memory methods below contain no awaits, so each runs as one
  // atomic step on the event loop, matching the Postgres semantics.
  async reserveOtpChallenge(input: {
    phoneHash: string; codeHash: string; ipHash: string | null;
    maxAttempts: number; expiresAt: Date;
  }, limits: OtpSendLimits): Promise<ReserveOtpResult> {
    const mine = this.challenges.filter((c) => c.phoneHash === input.phoneHash);
    const latest = mine[mine.length - 1];
    if (latest && !latest.consumedAt &&
        limits.now.getTime() - latest.createdAt.getTime() <
          limits.cooldownSeconds * 1000) {
      return { status: "cooldown" };
    }
    const hourAgo = limits.now.getTime() - 60 * 60 * 1000;
    const dayAgo = limits.now.getTime() - 24 * 60 * 60 * 1000;
    const phoneHour = mine.filter((c) => c.createdAt.getTime() >= hourAgo).length;
    const phoneDay = mine.filter((c) => c.createdAt.getTime() >= dayAgo).length;
    const ipHour = input.ipHash
      ? this.challenges.filter((c) =>
          c.ipHash === input.ipHash && c.createdAt.getTime() >= hourAgo).length
      : 0;
    if (phoneHour >= limits.maxPerPhoneHour ||
        phoneDay >= limits.maxPerPhoneDay ||
        (input.ipHash && ipHour >= limits.maxPerIpHour)) {
      return { status: "capped" };
    }
    const challenge = {
      id: randomUUID(), phoneHash: input.phoneHash, codeHash: input.codeHash,
      ipHash: input.ipHash, attempts: 0, maxAttempts: input.maxAttempts,
      expiresAt: input.expiresAt, consumedAt: null, createdAt: limits.now
    };
    this.challenges.push(challenge);
    return { status: "reserved", challenge };
  }

  async deleteOtpChallenge(id: string): Promise<void> {
    this.challenges = this.challenges.filter(
      (c) => !(c.id === id && !c.consumedAt));
  }

  async latestOtpChallenge(phoneHash: string): Promise<OtpChallenge | null> {
    const matches = this.challenges.filter((c) => c.phoneHash === phoneHash);
    return matches.length ? matches[matches.length - 1] : null;
  }

  async attemptOtpVerify(input: {
    id: string; codeHash: string; now: Date;
  }): Promise<"consumed" | "invalid"> {
    const challenge = this.challenges.find((c) => c.id === input.id);
    if (!challenge || challenge.consumedAt) return "invalid";
    const mine = this.challenges.filter((c) => c.phoneHash === challenge.phoneHash);
    if (mine[mine.length - 1].id !== challenge.id ||
        challenge.expiresAt <= input.now ||
        challenge.attempts >= challenge.maxAttempts) {
      return "invalid";
    }
    if (!codeHashesEqual(challenge.codeHash, input.codeHash)) {
      challenge.attempts += 1;
      return "invalid";
    }
    challenge.consumedAt = input.now;
    return "consumed";
  }

  async upsertUserByPhone(phoneE164: string): Promise<AuthUser> {
    for (const user of this.users.values()) {
      if (user.phoneE164 === phoneE164) return user;
    }
    const user = {
      id: randomUUID(), role: "worker" as Role,
      displayName: null, area: null, phoneE164
    };
    this.users.set(user.id, user);
    return user;
  }

  async getUserById(id: string): Promise<AuthUser | null> {
    return this.users.get(id) ?? null;
  }

  async createRefreshToken(input: {
    userId: string; tokenHash: string; familyId: string; expiresAt: Date;
  }): Promise<RefreshTokenRecord> {
    const record = {
      id: randomUUID(), userId: input.userId, familyId: input.familyId,
      expiresAt: input.expiresAt, revokedAt: null, replacedById: null,
      tokenHash: input.tokenHash
    };
    this.refreshTokens.set(input.tokenHash, record);
    return record;
  }

  async findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.refreshTokens.get(tokenHash) ?? null;
  }

  async rotateRefreshToken(input: {
    tokenHash: string;
    replacement: { tokenHash: string; expiresAt: Date };
    now: Date;
  }): Promise<RotateRefreshResult> {
    const record = this.refreshTokens.get(input.tokenHash);
    if (!record) return { status: "invalid" };
    if (record.revokedAt) {
      for (const token of this.refreshTokens.values()) {
        if (token.familyId === record.familyId) {
          token.revokedAt = token.revokedAt ?? input.now;
        }
      }
      return { status: "reused" };
    }
    if (record.expiresAt <= input.now) return { status: "invalid" };
    const user = this.users.get(record.userId);
    if (!user) return { status: "invalid" };
    const replacement = {
      id: randomUUID(), userId: record.userId, familyId: record.familyId,
      expiresAt: input.replacement.expiresAt, revokedAt: null,
      replacedById: null, tokenHash: input.replacement.tokenHash
    };
    this.refreshTokens.set(input.replacement.tokenHash, replacement);
    record.revokedAt = input.now;
    record.replacedById = replacement.id;
    return { status: "rotated", user };
  }

  async revokeRefreshToken(id: string, replacedById?: string): Promise<void> {
    for (const record of this.refreshTokens.values()) {
      if (record.id === id && !record.revokedAt) {
        record.revokedAt = new Date();
        record.replacedById = replacedById ?? null;
      }
    }
  }

  async revokeRefreshFamily(familyId: string): Promise<void> {
    for (const record of this.refreshTokens.values()) {
      if (record.familyId === familyId) record.revokedAt = record.revokedAt ?? new Date();
    }
  }
  async deleteAccount(userId: string): Promise<boolean> {
    const user = this.users.get(userId);
    if (!user) return false;
    this.users.delete(userId);
    for (const token of this.refreshTokens.values()) {
      if (token.userId === userId) token.revokedAt = token.revokedAt ?? new Date();
    }
    return true;
  }
}
