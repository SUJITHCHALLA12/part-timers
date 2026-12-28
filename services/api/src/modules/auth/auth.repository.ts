import { randomUUID } from "node:crypto";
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

export interface AuthRepository {
  createOtpChallenge(input: {
    phoneHash: string; codeHash: string; ipHash: string | null;
    maxAttempts: number; expiresAt: Date;
  }): Promise<OtpChallenge>;
  latestOtpChallenge(phoneHash: string): Promise<OtpChallenge | null>;
  countOtpRequests(input: { phoneHash?: string; ipHash?: string; since: Date }): Promise<number>;
  incrementOtpAttempts(id: string): Promise<void>;
  consumeOtpChallenge(id: string): Promise<void>;
  upsertUserByPhone(phoneE164: string): Promise<AuthUser>;
  getUserById(id: string): Promise<AuthUser | null>;
  createRefreshToken(input: {
    userId: string; tokenHash: string; familyId: string; expiresAt: Date;
  }): Promise<RefreshTokenRecord>;
  findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeRefreshToken(id: string, replacedById?: string): Promise<void>;
  revokeRefreshFamily(familyId: string): Promise<void>;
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

export class PgAuthRepository implements AuthRepository {
  constructor(private pool: DbPool) {}

  async createOtpChallenge(input: {
    phoneHash: string; codeHash: string; ipHash: string | null;
    maxAttempts: number; expiresAt: Date;
  }): Promise<OtpChallenge> {
    const res = await this.pool.query(
      `INSERT INTO otp_challenges (phone_hash, code_hash, ip_hash, max_attempts, expires_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [input.phoneHash, input.codeHash, input.ipHash, input.maxAttempts, input.expiresAt]);
    return toChallenge(res.rows[0] as ChallengeRow);
  }

  async latestOtpChallenge(phoneHash: string): Promise<OtpChallenge | null> {
    const res = await this.pool.query(
      `SELECT * FROM otp_challenges WHERE phone_hash = $1
       ORDER BY created_at DESC LIMIT 1`, [phoneHash]);
    return res.rows[0] ? toChallenge(res.rows[0] as ChallengeRow) : null;
  }

  async countOtpRequests(input: { phoneHash?: string; ipHash?: string; since: Date }): Promise<number> {
    if (input.phoneHash) {
      const res = await this.pool.query(
        `SELECT count(*)::int AS n FROM otp_challenges
         WHERE phone_hash = $1 AND created_at >= $2`, [input.phoneHash, input.since]);
      return Number(res.rows[0].n);
    }
    const res = await this.pool.query(
      `SELECT count(*)::int AS n FROM otp_challenges
       WHERE ip_hash = $1 AND created_at >= $2`, [input.ipHash, input.since]);
    return Number(res.rows[0].n);
  }

  async incrementOtpAttempts(id: string): Promise<void> {
    await this.pool.query(
      "UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1", [id]);
  }

  async consumeOtpChallenge(id: string): Promise<void> {
    await this.pool.query(
      "UPDATE otp_challenges SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL", [id]);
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

  async revokeRefreshToken(id: string, replacedById?: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens
       SET revoked_at = COALESCE(revoked_at, now()), replaced_by_id = $2,
           last_used_at = now()
       WHERE id = $1`, [id, replacedById ?? null]);
  }

  async revokeRefreshFamily(familyId: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now())
       WHERE family_id = $1`, [familyId]);
  }
}

/** In-memory repository for unit tests; same semantics, no persistence. */
export class MemoryAuthRepository implements AuthRepository {
  challenges: Array<OtpChallenge & { ipHash: string | null }> = [];
  users = new Map<string, AuthUser & { phoneE164: string }>();
  refreshTokens = new Map<string, RefreshTokenRecord & { tokenHash: string }>();

  async createOtpChallenge(input: {
    phoneHash: string; codeHash: string; ipHash: string | null;
    maxAttempts: number; expiresAt: Date;
  }): Promise<OtpChallenge> {
    const challenge = {
      id: randomUUID(), phoneHash: input.phoneHash, codeHash: input.codeHash,
      ipHash: input.ipHash, attempts: 0, maxAttempts: input.maxAttempts,
      expiresAt: input.expiresAt, consumedAt: null, createdAt: new Date()
    };
    this.challenges.push(challenge);
    return challenge;
  }

  async latestOtpChallenge(phoneHash: string): Promise<OtpChallenge | null> {
    const matches = this.challenges.filter((c) => c.phoneHash === phoneHash);
    return matches.length ? matches[matches.length - 1] : null;
  }

  async countOtpRequests(input: { phoneHash?: string; ipHash?: string; since: Date }): Promise<number> {
    return this.challenges.filter((c) =>
      c.createdAt >= input.since &&
      (input.phoneHash ? c.phoneHash === input.phoneHash : c.ipHash === input.ipHash)).length;
  }

  async incrementOtpAttempts(id: string): Promise<void> {
    const challenge = this.challenges.find((c) => c.id === id);
    if (challenge) challenge.attempts += 1;
  }

  async consumeOtpChallenge(id: string): Promise<void> {
    const challenge = this.challenges.find((c) => c.id === id);
    if (challenge && !challenge.consumedAt) challenge.consumedAt = new Date();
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

  async revokeRefreshToken(id: string, replacedById?: string): Promise<void> {
    for (const record of this.refreshTokens.values()) {
      if (record.id === id) {
        record.revokedAt = record.revokedAt ?? new Date();
        record.replacedById = replacedById ?? null;
      }
    }
  }

  async revokeRefreshFamily(familyId: string): Promise<void> {
    for (const record of this.refreshTokens.values()) {
      if (record.familyId === familyId) record.revokedAt = record.revokedAt ?? new Date();
    }
  }
}
