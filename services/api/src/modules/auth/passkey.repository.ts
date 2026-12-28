import { randomUUID } from "node:crypto";
import type { DbPool } from "../../db";

export interface PasskeyCredential {
  id: string;
  userId: string;
  credentialId: string;
  publicKey: Buffer;
  counter: number;
  transports: string[];
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  name: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface WebAuthnChallenge {
  id: string;
  userId: string | null;
  challenge: string;
  type: "registration" | "authentication";
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface PasskeyRepository {
  createChallenge(input: {
    userId: string | null;
    challenge: string;
    type: "registration" | "authentication";
    expiresAt: Date;
  }): Promise<WebAuthnChallenge>;
  /** Atomically consume a challenge; null if missing, used, expired or mismatched. */
  consumeChallenge(input: {
    id: string;
    type: "registration" | "authentication";
    userId: string | null;
    now: Date;
  }): Promise<WebAuthnChallenge | null>;
  createCredential(input: {
    userId: string;
    credentialId: string;
    publicKey: Buffer;
    counter: number;
    transports: string[];
    deviceType: "singleDevice" | "multiDevice";
    backedUp: boolean;
    name: string | null;
  }): Promise<PasskeyCredential>;
  findCredentialByCredentialId(credentialId: string): Promise<PasskeyCredential | null>;
  listCredentials(userId: string): Promise<PasskeyCredential[]>;
  deleteCredential(userId: string, id: string): Promise<boolean>;
  updateCredentialAfterLogin(id: string, counter: number, backedUp: boolean): Promise<void>;
}

interface CredentialRow {
  id: string; user_id: string; credential_id: string; public_key: Buffer;
  counter: string; transports: string[]; device_type: "singleDevice" | "multiDevice";
  backed_up: boolean; name: string | null; created_at: Date; last_used_at: Date | null;
}

function toCredential(row: CredentialRow): PasskeyCredential {
  return {
    id: row.id, userId: row.user_id, credentialId: row.credential_id,
    publicKey: row.public_key, counter: Number(row.counter),
    transports: row.transports ?? [], deviceType: row.device_type,
    backedUp: row.backed_up, name: row.name,
    createdAt: new Date(row.created_at),
    lastUsedAt: row.last_used_at ? new Date(row.last_used_at) : null
  };
}

interface ChallengeRow {
  id: string; user_id: string | null; challenge: string;
  type: "registration" | "authentication"; expires_at: Date;
  consumed_at: Date | null; created_at: Date;
}

function toChallenge(row: ChallengeRow): WebAuthnChallenge {
  return {
    id: row.id, userId: row.user_id, challenge: row.challenge, type: row.type,
    expiresAt: new Date(row.expires_at),
    consumedAt: row.consumed_at ? new Date(row.consumed_at) : null,
    createdAt: new Date(row.created_at)
  };
}

export class PgPasskeyRepository implements PasskeyRepository {
  constructor(private pool: DbPool) {}

  async createChallenge(input: {
    userId: string | null; challenge: string;
    type: "registration" | "authentication"; expiresAt: Date;
  }): Promise<WebAuthnChallenge> {
    const res = await this.pool.query(
      `INSERT INTO webauthn_challenges (user_id, challenge, type, expires_at)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [input.userId, input.challenge, input.type, input.expiresAt]);
    return toChallenge(res.rows[0] as ChallengeRow);
  }

  async consumeChallenge(input: {
    id: string; type: "registration" | "authentication";
    userId: string | null; now: Date;
  }): Promise<WebAuthnChallenge | null> {
    const res = await this.pool.query(
      `UPDATE webauthn_challenges SET consumed_at = now()
       WHERE id = $1 AND type = $2 AND consumed_at IS NULL AND expires_at > $3
         AND user_id IS NOT DISTINCT FROM $4
       RETURNING *`,
      [input.id, input.type, input.now, input.userId]);
    return res.rows[0] ? toChallenge(res.rows[0] as ChallengeRow) : null;
  }

  async createCredential(input: {
    userId: string; credentialId: string; publicKey: Buffer; counter: number;
    transports: string[]; deviceType: "singleDevice" | "multiDevice";
    backedUp: boolean; name: string | null;
  }): Promise<PasskeyCredential> {
    const res = await this.pool.query(
      `INSERT INTO webauthn_credentials
         (user_id, credential_id, public_key, counter, transports, device_type, backed_up, name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [input.userId, input.credentialId, input.publicKey, input.counter,
       input.transports, input.deviceType, input.backedUp, input.name]);
    return toCredential(res.rows[0] as CredentialRow);
  }

  async findCredentialByCredentialId(credentialId: string): Promise<PasskeyCredential | null> {
    const res = await this.pool.query(
      "SELECT * FROM webauthn_credentials WHERE credential_id = $1", [credentialId]);
    return res.rows[0] ? toCredential(res.rows[0] as CredentialRow) : null;
  }

  async listCredentials(userId: string): Promise<PasskeyCredential[]> {
    const res = await this.pool.query(
      `SELECT * FROM webauthn_credentials WHERE user_id = $1
       ORDER BY created_at ASC`, [userId]);
    return (res.rows as CredentialRow[]).map(toCredential);
  }

  async deleteCredential(userId: string, id: string): Promise<boolean> {
    const res = await this.pool.query(
      "DELETE FROM webauthn_credentials WHERE id = $1 AND user_id = $2", [id, userId]);
    return (res.rowCount ?? 0) > 0;
  }

  async updateCredentialAfterLogin(id: string, counter: number, backedUp: boolean): Promise<void> {
    await this.pool.query(
      `UPDATE webauthn_credentials
       SET counter = $2, backed_up = $3, last_used_at = now() WHERE id = $1`,
      [id, counter, backedUp]);
  }
}

/** In-memory repository for unit tests; same semantics, no persistence. */
export class MemoryPasskeyRepository implements PasskeyRepository {
  challenges: WebAuthnChallenge[] = [];
  credentials: PasskeyCredential[] = [];

  async createChallenge(input: {
    userId: string | null; challenge: string;
    type: "registration" | "authentication"; expiresAt: Date;
  }): Promise<WebAuthnChallenge> {
    const challenge = {
      id: randomUUID(), userId: input.userId, challenge: input.challenge,
      type: input.type, expiresAt: input.expiresAt, consumedAt: null,
      createdAt: new Date()
    };
    this.challenges.push(challenge);
    return challenge;
  }

  async consumeChallenge(input: {
    id: string; type: "registration" | "authentication";
    userId: string | null; now: Date;
  }): Promise<WebAuthnChallenge | null> {
    const challenge = this.challenges.find((c) =>
      c.id === input.id && c.type === input.type && !c.consumedAt &&
      c.expiresAt > input.now && c.userId === input.userId);
    if (!challenge) return null;
    challenge.consumedAt = input.now;
    return challenge;
  }

  async createCredential(input: {
    userId: string; credentialId: string; publicKey: Buffer; counter: number;
    transports: string[]; deviceType: "singleDevice" | "multiDevice";
    backedUp: boolean; name: string | null;
  }): Promise<PasskeyCredential> {
    if (this.credentials.some((c) => c.credentialId === input.credentialId)) {
      throw Object.assign(new Error("duplicate credential"), { code: "23505" });
    }
    const credential = {
      id: randomUUID(), ...input, createdAt: new Date(), lastUsedAt: null
    };
    this.credentials.push(credential);
    return credential;
  }

  async findCredentialByCredentialId(credentialId: string): Promise<PasskeyCredential | null> {
    return this.credentials.find((c) => c.credentialId === credentialId) ?? null;
  }

  async listCredentials(userId: string): Promise<PasskeyCredential[]> {
    return this.credentials.filter((c) => c.userId === userId);
  }

  async deleteCredential(userId: string, id: string): Promise<boolean> {
    const before = this.credentials.length;
    this.credentials = this.credentials.filter(
      (c) => !(c.id === id && c.userId === userId));
    return this.credentials.length < before;
  }

  async updateCredentialAfterLogin(id: string, counter: number, backedUp: boolean): Promise<void> {
    const credential = this.credentials.find((c) => c.id === id);
    if (credential) {
      credential.counter = counter;
      credential.backedUp = backedUp;
      credential.lastUsedAt = new Date();
    }
  }
}
