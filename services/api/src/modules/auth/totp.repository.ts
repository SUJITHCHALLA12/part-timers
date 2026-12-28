import { randomUUID } from "node:crypto";
import type { DbPool } from "../../db";

export interface UserTotp {
  userId: string;
  secretEncrypted: string;
  enabled: boolean;
  confirmedAt: Date | null;
  lastUsedStep: number | null;
  createdAt: Date;
}

export interface TotpRepository {
  get(userId: string): Promise<UserTotp | null>;
  upsertPending(userId: string, secretEncrypted: string): Promise<void>;
  enable(userId: string, lastUsedStep: number): Promise<void>;
  setLastUsedStep(userId: string, step: number): Promise<void>;
  delete(userId: string): Promise<void>;
  replaceRecoveryCodes(userId: string, codeHashes: string[]): Promise<void>;
  /** Mark a matching unused recovery code used; true if one matched. */
  consumeRecoveryCode(userId: string, codeHash: string): Promise<boolean>;
  countRecoveryCodes(userId: string): Promise<number>;
  /** Increment failed attempts for an MFA token; returns the new count. */
  incrementMfaAttempts(tokenHash: string, expiresAt: Date): Promise<number>;
  getMfaAttempts(tokenHash: string): Promise<number>;
  /** Mark an MFA token consumed so it cannot be exchanged twice. */
  consumeMfaToken(tokenHash: string, expiresAt: Date): Promise<void>;
}

interface TotpRow {
  user_id: string; secret_encrypted: string; enabled: boolean;
  confirmed_at: Date | null; last_used_step: string | null; created_at: Date;
}

function toTotp(row: TotpRow): UserTotp {
  return {
    userId: row.user_id, secretEncrypted: row.secret_encrypted,
    enabled: row.enabled,
    confirmedAt: row.confirmed_at ? new Date(row.confirmed_at) : null,
    lastUsedStep: row.last_used_step === null ? null : Number(row.last_used_step),
    createdAt: new Date(row.created_at)
  };
}

export class PgTotpRepository implements TotpRepository {
  constructor(private pool: DbPool) {}

  async get(userId: string): Promise<UserTotp | null> {
    const res = await this.pool.query(
      "SELECT * FROM user_totp WHERE user_id = $1", [userId]);
    return res.rows[0] ? toTotp(res.rows[0] as TotpRow) : null;
  }

  async upsertPending(userId: string, secretEncrypted: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO user_totp (user_id, secret_encrypted, enabled)
       VALUES ($1, $2, false)
       ON CONFLICT (user_id) DO UPDATE
         SET secret_encrypted = EXCLUDED.secret_encrypted,
             enabled = false, confirmed_at = NULL, last_used_step = NULL,
             updated_at = now()`,
      [userId, secretEncrypted]);
  }

  async enable(userId: string, lastUsedStep: number): Promise<void> {
    await this.pool.query(
      `UPDATE user_totp SET enabled = true, confirmed_at = now(),
         last_used_step = $2, updated_at = now() WHERE user_id = $1`,
      [userId, lastUsedStep]);
  }

  async setLastUsedStep(userId: string, step: number): Promise<void> {
    await this.pool.query(
      "UPDATE user_totp SET last_used_step = $2, updated_at = now() WHERE user_id = $1",
      [userId, step]);
  }

  async delete(userId: string): Promise<void> {
    await this.pool.query("DELETE FROM totp_recovery_codes WHERE user_id = $1", [userId]);
    await this.pool.query("DELETE FROM user_totp WHERE user_id = $1", [userId]);
  }

  async replaceRecoveryCodes(userId: string, codeHashes: string[]): Promise<void> {
    await this.pool.query("DELETE FROM totp_recovery_codes WHERE user_id = $1", [userId]);
    for (const hash of codeHashes) {
      await this.pool.query(
        "INSERT INTO totp_recovery_codes (user_id, code_hash) VALUES ($1, $2)",
        [userId, hash]);
    }
  }

  async consumeRecoveryCode(userId: string, codeHash: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE totp_recovery_codes SET used_at = now()
       WHERE id = (SELECT id FROM totp_recovery_codes
                   WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL
                   LIMIT 1)
       RETURNING id`,
      [userId, codeHash]);
    return res.rows.length > 0;
  }

  async countRecoveryCodes(userId: string): Promise<number> {
    const res = await this.pool.query(
      `SELECT count(*)::int AS n FROM totp_recovery_codes
       WHERE user_id = $1 AND used_at IS NULL`, [userId]);
    return Number(res.rows[0].n);
  }

  async incrementMfaAttempts(tokenHash: string, expiresAt: Date): Promise<number> {
    const res = await this.pool.query(
      `INSERT INTO totp_mfa_attempts (token_hash, attempts, expires_at)
       VALUES ($1, 1, $2)
       ON CONFLICT (token_hash) DO UPDATE
         SET attempts = totp_mfa_attempts.attempts + 1
       RETURNING attempts`,
      [tokenHash, expiresAt]);
    return Number(res.rows[0].attempts);
  }

  async getMfaAttempts(tokenHash: string): Promise<number> {
    const res = await this.pool.query(
      "SELECT attempts FROM totp_mfa_attempts WHERE token_hash = $1", [tokenHash]);
    return res.rows[0] ? Number(res.rows[0].attempts) : 0;
  }

  async consumeMfaToken(tokenHash: string, expiresAt: Date): Promise<void> {
    await this.pool.query(
      `INSERT INTO totp_mfa_attempts (token_hash, attempts, expires_at)
       VALUES ($1, 999, $2)
       ON CONFLICT (token_hash) DO UPDATE SET attempts = 999`,
      [tokenHash, expiresAt]);
  }
}

/** In-memory repository for unit tests; same semantics, no persistence. */
export class MemoryTotpRepository implements TotpRepository {
  records = new Map<string, UserTotp>();
  recoveryCodes: Array<{ id: string; userId: string; codeHash: string; usedAt: Date | null }> = [];
  mfaAttempts = new Map<string, number>();

  async get(userId: string): Promise<UserTotp | null> {
    return this.records.get(userId) ?? null;
  }

  async upsertPending(userId: string, secretEncrypted: string): Promise<void> {
    this.records.set(userId, {
      userId, secretEncrypted, enabled: false, confirmedAt: null,
      lastUsedStep: null, createdAt: new Date()
    });
  }

  async enable(userId: string, lastUsedStep: number): Promise<void> {
    const record = this.records.get(userId);
    if (record) {
      record.enabled = true;
      record.confirmedAt = new Date();
      record.lastUsedStep = lastUsedStep;
    }
  }

  async setLastUsedStep(userId: string, step: number): Promise<void> {
    const record = this.records.get(userId);
    if (record) record.lastUsedStep = step;
  }

  async delete(userId: string): Promise<void> {
    this.records.delete(userId);
    this.recoveryCodes = this.recoveryCodes.filter((c) => c.userId !== userId);
  }

  async replaceRecoveryCodes(userId: string, codeHashes: string[]): Promise<void> {
    this.recoveryCodes = this.recoveryCodes.filter((c) => c.userId !== userId);
    for (const codeHash of codeHashes) {
      this.recoveryCodes.push({ id: randomUUID(), userId, codeHash, usedAt: null });
    }
  }

  async consumeRecoveryCode(userId: string, codeHash: string): Promise<boolean> {
    const code = this.recoveryCodes.find(
      (c) => c.userId === userId && c.codeHash === codeHash && !c.usedAt);
    if (!code) return false;
    code.usedAt = new Date();
    return true;
  }

  async countRecoveryCodes(userId: string): Promise<number> {
    return this.recoveryCodes.filter((c) => c.userId === userId && !c.usedAt).length;
  }

  async incrementMfaAttempts(tokenHash: string): Promise<number> {
    const next = (this.mfaAttempts.get(tokenHash) ?? 0) + 1;
    this.mfaAttempts.set(tokenHash, next);
    return next;
  }

  async getMfaAttempts(tokenHash: string): Promise<number> {
    return this.mfaAttempts.get(tokenHash) ?? 0;
  }

  async consumeMfaToken(tokenHash: string): Promise<void> {
    this.mfaAttempts.set(tokenHash, 999);
  }
}
