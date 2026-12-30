import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";

/**
 * Payment details, pre-launch design:
 * - Only masked display data is stored. Full bank account / card
 *   numbers are never accepted by this API; they will be entered on
 *   the payment provider's own screen when payouts launch and only a
 *   provider token kept (provider_token column, currently always null).
 * - UPI ids and GSTINs are stored masked plus a keyed HMAC-SHA256
 *   fingerprint (duplicate detection), never in full, so reads can
 *   never leak them and a database leak cannot be brute-forced
 *   offline against candidate handles. The fingerprint key is the
 *   PAYMENT_HASH_SECRET env var; without it, UPI/GSTIN writes fail
 *   closed. Rows written before keyed fingerprints carry a plain
 *   SHA-256 hash; they are matched once on re-save and upgraded to
 *   the keyed form (prefixed "v2:") in place.
 * - verification_status stays 'pending' until a provider verifies.
 * - Writes require an active (not deleted) account, so a still-valid
 *   access token cannot recreate payment data after account deletion.
 */

export interface PayoutMethod {
  id: string;
  type: "upi" | "bank";
  holder_name: string;
  /** e.g. "su***@okbank" for UPI, "••••1234" for bank. */
  masked: string;
  ifsc: string | null;
  is_default: boolean;
  verification_status: "pending" | "verified" | "failed";
  created_at: string;
  updated_at: string;
}

export interface BillingProfile {
  billing_name: string;
  gstin_masked: string | null;
  verification_status: "pending" | "verified" | "failed";
  updated_at: string;
}

export interface PaymentDetails {
  payments_status: "coming_soon";
  payout_methods: PayoutMethod[];
  billing: BillingProfile | null;
}

export type PayoutMethodInput =
  | { type: "upi"; holder_name: string; upi_id: string; is_default?: boolean }
  | { type: "bank"; holder_name: string; bank_last4: string; ifsc: string; is_default?: boolean };

/** Omitting gstin preserves the saved one; clear_gstin removes it. */
export interface BillingInput {
  billing_name: string;
  gstin?: string;
  clear_gstin?: boolean;
}

export interface PaymentsRepository {
  getDetails(userId: string): Promise<PaymentDetails>;
  upsertMethod(userId: string, input: PayoutMethodInput): Promise<PayoutMethod>;
  deleteMethod(userId: string, id: string): Promise<{ deleted: true }>;
  upsertBilling(userId: string, input: BillingInput): Promise<BillingProfile>;
  deleteBilling(userId: string): Promise<{ deleted: true }>;
}

export const UPI_PATTERN = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Write cap, matching the read limit so saved methods stay manageable. */
export const MAX_PAYOUT_METHODS = 10;

const legacyHash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export function paymentFingerprint(secret: string, value: string): string {
  return `v2:${createHmac("sha256", secret).update(value).digest("hex")}`;
}

export function maskUpi(upiId: string): string {
  const [local, handle] = upiId.toLowerCase().split("@");
  // Short local parts are masked in full; revealing the first two
  // characters of a two-to-four character id would expose most of it.
  if (local.length <= 4) return `***@${handle}`;
  return `${local.slice(0, 2)}***@${handle}`;
}
export function maskGstin(gstin: string): string {
  return `${gstin.slice(0, 2)}*********${gstin.slice(-3)}`;
}

interface StoredMethod extends PayoutMethod { upi_hash: string | null }
interface StoredBilling extends BillingProfile { gstin_hash: string | null }

function publicMethod(m: StoredMethod): PayoutMethod {
  return {
    id: m.id, type: m.type, holder_name: m.holder_name, masked: m.masked,
    ifsc: m.ifsc, is_default: m.is_default,
    verification_status: m.verification_status,
    created_at: m.created_at, updated_at: m.updated_at
  };
}

function methodFromRow(r: Record<string, unknown>): PayoutMethod {
  return {
    id: String(r.id), type: r.type as "upi" | "bank",
    holder_name: String(r.holder_name),
    masked: r.type === "upi" ? String(r.upi_masked) : `••••${String(r.bank_last4)}`,
    ifsc: r.ifsc ? String(r.ifsc) : null,
    is_default: Boolean(r.is_default),
    verification_status: r.verification_status as PayoutMethod["verification_status"],
    created_at: new Date(r.created_at as string).toISOString(),
    updated_at: new Date(r.updated_at as string).toISOString()
  };
}

function billingFromRow(r: Record<string, unknown>): BillingProfile {
  return {
    billing_name: String(r.billing_name),
    gstin_masked: r.gstin_masked ? String(r.gstin_masked) : null,
    verification_status: r.verification_status as BillingProfile["verification_status"],
    updated_at: new Date(r.updated_at as string).toISOString()
  };
}

const accountGone = () =>
  new ApiError(401, "UNAUTHORISED", "Sign in to continue");

export class PgPaymentsRepository implements PaymentsRepository {
  constructor(private pool: DbPool, private hashSecret?: string) {}

  private fingerprint(value: string): string {
    if (!this.hashSecret) {
      throw new ApiError(503, "PAYMENTS_UNAVAILABLE",
        "Payment details are temporarily unavailable");
    }
    return paymentFingerprint(this.hashSecret, value);
  }

  /** Locks the user row (serialising this user's payment writes) and
   *  rejects writes for deleted accounts. */
  private async lockActiveUser(client: PoolClient, userId: string): Promise<void> {
    const user = await client.query(
      "SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [userId]);
    if (!user.rows[0]) throw accountGone();
  }

  async getDetails(userId: string): Promise<PaymentDetails> {
    const methods = await this.pool.query(
      `SELECT id, type, holder_name, upi_masked, bank_last4, ifsc,
              is_default, verification_status, created_at, updated_at
       FROM payout_methods WHERE user_id = $1
       ORDER BY is_default DESC, created_at DESC LIMIT ${MAX_PAYOUT_METHODS}`,
      [userId]
    );
    const billing = await this.pool.query(
      `SELECT billing_name, gstin_masked, verification_status, updated_at
       FROM employer_billing_profiles WHERE user_id = $1`,
      [userId]
    );
    const b = billing.rows[0] as Record<string, unknown> | undefined;
    return {
      payments_status: "coming_soon",
      payout_methods: (methods.rows as Array<Record<string, unknown>>)
        .map(methodFromRow),
      billing: b ? billingFromRow(b) : null
    };
  }

  async upsertMethod(userId: string, input: PayoutMethodInput): Promise<PayoutMethod> {
    const upiId = input.type === "upi" ? input.upi_id.toLowerCase() : null;
    const upiHash = upiId ? this.fingerprint(upiId) : null;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.lockActiveUser(client, userId);
      const existing = upiId
        ? await client.query(
            `SELECT id, is_default FROM payout_methods
             WHERE user_id = $1 AND upi_hash IN ($2, $3)`,
            [userId, upiHash, legacyHash(upiId)])
        : { rows: [] as Array<Record<string, unknown>> };
      const existingRow = existing.rows[0] as Record<string, unknown> | undefined;
      const stats = await client.query(
        `SELECT COUNT(*)::int AS n,
                COALESCE(BOOL_OR(is_default), false) AS has_default
         FROM payout_methods WHERE user_id = $1`, [userId]);
      const count = Number(stats.rows[0].n);
      if (!existingRow && count >= MAX_PAYOUT_METHODS) {
        throw new ApiError(409, "PAYOUT_METHOD_LIMIT",
          `You can save up to ${MAX_PAYOUT_METHODS} payout methods`);
      }
      // Omitted is_default preserves an existing method's flag (and
      // repairs a missing default); only an explicit value changes it.
      const isDefault = input.is_default ??
        (existingRow
          ? Boolean(existingRow.is_default) || !stats.rows[0].has_default
          : count === 0);
      if (isDefault) {
        await client.query(
          "UPDATE payout_methods SET is_default = false WHERE user_id = $1",
          [userId]);
      }
      let result;
      if (existingRow) {
        // Re-save of a known UPI id (including a legacy unkeyed-hash
        // row, upgraded to the keyed fingerprint here).
        result = await client.query(
          `UPDATE payout_methods SET holder_name = $3, upi_masked = $4,
                  upi_hash = $5, is_default = $6, updated_at = now()
           WHERE user_id = $1 AND id = $2
           RETURNING id, type, holder_name, upi_masked, bank_last4, ifsc,
                     is_default, verification_status, created_at, updated_at`,
          [userId, existingRow.id, input.holder_name,
           maskUpi(upiId as string), upiHash, isDefault]);
      } else {
        result = await client.query(
          `INSERT INTO payout_methods
             (user_id, type, holder_name, upi_masked, upi_hash, bank_last4, ifsc, is_default)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, type, holder_name, upi_masked, bank_last4, ifsc,
                     is_default, verification_status, created_at, updated_at`,
          [userId, input.type, input.holder_name,
           upiId ? maskUpi(upiId) : null, upiHash,
           input.type === "bank" ? input.bank_last4 : null,
           input.type === "bank" ? input.ifsc : null, isDefault]);
      }
      await client.query("COMMIT");
      return methodFromRow(result.rows[0] as Record<string, unknown>);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteMethod(userId: string, id: string): Promise<{ deleted: true }> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const deleted = await client.query(
        "DELETE FROM payout_methods WHERE user_id = $1 AND id = $2 RETURNING is_default",
        [userId, id]);
      if (!deleted.rows[0]) {
        throw new ApiError(404, "PAYOUT_METHOD_NOT_FOUND", "Payment method not found");
      }
      if (deleted.rows[0].is_default) {
        // Promote the oldest remaining method so payout setup always
        // has a selected method while any method remains.
        await client.query(
          `UPDATE payout_methods SET is_default = true, updated_at = now()
           WHERE id = (SELECT id FROM payout_methods WHERE user_id = $1
                       ORDER BY created_at ASC LIMIT 1)`,
          [userId]);
      }
      await client.query("COMMIT");
      return { deleted: true };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async upsertBilling(userId: string, input: BillingInput): Promise<BillingProfile> {
    const gstin = input.gstin?.toUpperCase();
    const gstinHash = gstin ? this.fingerprint(gstin) : null;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.lockActiveUser(client, userId);
      // Omitted gstin preserves the saved mask/fingerprint; only
      // clear_gstin removes it. A newly supplied GSTIN resets
      // verification to pending.
      const result = await client.query(
        `INSERT INTO employer_billing_profiles
           (user_id, billing_name, gstin_masked, gstin_hash)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE SET
           billing_name = EXCLUDED.billing_name,
           gstin_masked = CASE WHEN $5 THEN NULL
             ELSE COALESCE(EXCLUDED.gstin_masked,
                           employer_billing_profiles.gstin_masked) END,
           gstin_hash = CASE WHEN $5 THEN NULL
             ELSE COALESCE(EXCLUDED.gstin_hash,
                           employer_billing_profiles.gstin_hash) END,
           verification_status = CASE WHEN EXCLUDED.gstin_hash IS NOT NULL
             THEN 'pending'
             ELSE employer_billing_profiles.verification_status END,
           updated_at = now()
         RETURNING billing_name, gstin_masked, verification_status, updated_at`,
        [userId, input.billing_name,
         gstin ? maskGstin(gstin) : null, gstinHash,
         Boolean(input.clear_gstin)]
      );
      await client.query("COMMIT");
      return billingFromRow(result.rows[0] as Record<string, unknown>);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteBilling(userId: string): Promise<{ deleted: true }> {
    await this.pool.query(
      "DELETE FROM employer_billing_profiles WHERE user_id = $1", [userId]);
    return { deleted: true };
  }
}

/** In-memory twin for tests; same masking/ownership semantics. */
export class MemoryPaymentsRepository implements PaymentsRepository {
  methods = new Map<string, StoredMethod & { user_id: string }>();
  billing = new Map<string, StoredBilling>();
  /** Test hook: writes for these users are rejected as deleted. */
  deletedUserIds = new Set<string>();
  private hashSecret: string;

  constructor(hashSecret?: string) {
    // Ephemeral per-instance key when none is supplied (tests only;
    // the Postgres repository fails closed without a configured key).
    this.hashSecret = hashSecret ?? randomBytes(32).toString("hex");
  }

  private assertActive(userId: string): void {
    if (this.deletedUserIds.has(userId)) throw accountGone();
  }

  async getDetails(userId: string): Promise<PaymentDetails> {
    const billing = this.billing.get(userId);
    return {
      payments_status: "coming_soon",
      payout_methods: [...this.methods.values()]
        .filter((m) => m.user_id === userId)
        .sort((a, b) => Number(b.is_default) - Number(a.is_default))
        .slice(0, MAX_PAYOUT_METHODS)
        .map(publicMethod),
      billing: billing ? {
        billing_name: billing.billing_name,
        gstin_masked: billing.gstin_masked,
        verification_status: billing.verification_status,
        updated_at: billing.updated_at
      } : null
    };
  }

  async upsertMethod(userId: string, input: PayoutMethodInput): Promise<PayoutMethod> {
    this.assertActive(userId);
    const mine = [...this.methods.values()].filter((m) => m.user_id === userId);
    const upiId = input.type === "upi" ? input.upi_id.toLowerCase() : null;
    const upiHash = upiId ? paymentFingerprint(this.hashSecret, upiId) : null;
    const existing = upiId
      ? mine.find((m) => m.upi_hash === upiHash ||
          m.upi_hash === legacyHash(upiId))
      : undefined;
    if (!existing && mine.length >= MAX_PAYOUT_METHODS) {
      throw new ApiError(409, "PAYOUT_METHOD_LIMIT",
        `You can save up to ${MAX_PAYOUT_METHODS} payout methods`);
    }
    const isDefault = input.is_default ??
      (existing
        ? existing.is_default || !mine.some((m) => m.is_default)
        : mine.length === 0);
    if (isDefault) mine.forEach((m) => { m.is_default = false; });
    const now = new Date().toISOString();
    const method: StoredMethod & { user_id: string } = existing ?? {
      id: randomUUID(), user_id: userId, type: input.type,
      holder_name: input.holder_name, masked: "", ifsc: null,
      is_default: isDefault, verification_status: "pending",
      created_at: now, updated_at: now, upi_hash: upiHash
    };
    method.holder_name = input.holder_name;
    method.is_default = isDefault;
    method.updated_at = now;
    method.upi_hash = upiHash;
    method.masked = input.type === "upi"
      ? maskUpi(input.upi_id) : `••••${input.bank_last4}`;
    method.ifsc = input.type === "bank" ? input.ifsc : null;
    this.methods.set(method.id, method);
    return publicMethod(method);
  }

  async deleteMethod(userId: string, id: string): Promise<{ deleted: true }> {
    const method = this.methods.get(id);
    if (!method || method.user_id !== userId) {
      throw new ApiError(404, "PAYOUT_METHOD_NOT_FOUND", "Payment method not found");
    }
    this.methods.delete(id);
    if (method.is_default) {
      const remaining = [...this.methods.values()]
        .filter((m) => m.user_id === userId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      if (remaining[0]) remaining[0].is_default = true;
    }
    return { deleted: true };
  }

  async upsertBilling(userId: string, input: BillingInput): Promise<BillingProfile> {
    this.assertActive(userId);
    const existing = this.billing.get(userId);
    const gstin = input.gstin?.toUpperCase();
    const profile: StoredBilling = {
      billing_name: input.billing_name,
      gstin_masked: input.clear_gstin ? null
        : gstin ? maskGstin(gstin) : existing?.gstin_masked ?? null,
      gstin_hash: input.clear_gstin ? null
        : gstin ? paymentFingerprint(this.hashSecret, gstin)
        : existing?.gstin_hash ?? null,
      verification_status: gstin ? "pending"
        : existing?.verification_status ?? "pending",
      updated_at: new Date().toISOString()
    };
    this.billing.set(userId, profile);
    return {
      billing_name: profile.billing_name,
      gstin_masked: profile.gstin_masked,
      verification_status: profile.verification_status,
      updated_at: profile.updated_at
    };
  }

  async deleteBilling(userId: string): Promise<{ deleted: true }> {
    this.billing.delete(userId);
    return { deleted: true };
  }
}
