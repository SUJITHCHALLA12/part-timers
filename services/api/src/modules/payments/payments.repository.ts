import { createHash, randomUUID } from "node:crypto";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";

/**
 * Payment details, pre-launch design:
 * - Only masked display data is stored. Full bank account / card
 *   numbers are never accepted by this API; they will be entered on
 *   the payment provider's own screen when payouts launch and only a
 *   provider token kept (provider_token column, currently always null).
 * - UPI ids and GSTINs are stored masked + SHA-256 hashed (duplicate
 *   detection), never in full, so reads can never leak them and a
 *   database leak exposes no usable handle. The user re-confirms the
 *   full value with the provider at payout launch.
 * - verification_status stays 'pending' until a provider verifies.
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

export interface BillingInput { billing_name: string; gstin?: string }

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

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function maskUpi(upiId: string): string {
  const [local, handle] = upiId.toLowerCase().split("@");
  return `${local.slice(0, 2)}***@${handle}`;
}
export function maskGstin(gstin: string): string {
  return `${gstin.slice(0, 2)}*********${gstin.slice(-3)}`;
}

interface StoredMethod extends PayoutMethod { upi_hash: string | null }

function publicMethod(m: StoredMethod): PayoutMethod {
  return {
    id: m.id, type: m.type, holder_name: m.holder_name, masked: m.masked,
    ifsc: m.ifsc, is_default: m.is_default,
    verification_status: m.verification_status,
    created_at: m.created_at, updated_at: m.updated_at
  };
}

export class PgPaymentsRepository implements PaymentsRepository {
  constructor(private pool: DbPool) {}

  async getDetails(userId: string): Promise<PaymentDetails> {
    const methods = await this.pool.query(
      `SELECT id, type, holder_name, upi_masked, bank_last4, ifsc,
              is_default, verification_status, created_at, updated_at
       FROM payout_methods WHERE user_id = $1
       ORDER BY is_default DESC, created_at DESC LIMIT 10`,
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
      payout_methods: (methods.rows as Array<Record<string, unknown>>).map((r) => ({
        id: String(r.id),
        type: r.type as "upi" | "bank",
        holder_name: String(r.holder_name),
        masked: r.type === "upi" ? String(r.upi_masked) : `••••${String(r.bank_last4)}`,
        ifsc: r.ifsc ? String(r.ifsc) : null,
        is_default: Boolean(r.is_default),
        verification_status: r.verification_status as PayoutMethod["verification_status"],
        created_at: new Date(r.created_at as string).toISOString(),
        updated_at: new Date(r.updated_at as string).toISOString()
      })),
      billing: b ? {
        billing_name: String(b.billing_name),
        gstin_masked: b.gstin_masked ? String(b.gstin_masked) : null,
        verification_status: b.verification_status as BillingProfile["verification_status"],
        updated_at: new Date(b.updated_at as string).toISOString()
      } : null
    };
  }

  async upsertMethod(userId: string, input: PayoutMethodInput): Promise<PayoutMethod> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const count = await client.query(
        "SELECT COUNT(*)::int AS n FROM payout_methods WHERE user_id = $1", [userId]);
      const isDefault = input.is_default ?? Number(count.rows[0].n) === 0;
      if (isDefault) {
        await client.query(
          "UPDATE payout_methods SET is_default = false WHERE user_id = $1", [userId]);
      }
      const upiId = input.type === "upi" ? input.upi_id.toLowerCase() : null;
      const result = await client.query(
        `INSERT INTO payout_methods
           (user_id, type, holder_name, upi_masked, upi_hash, bank_last4, ifsc, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id, upi_hash) WHERE upi_hash IS NOT NULL
         DO UPDATE SET holder_name = EXCLUDED.holder_name,
                       is_default = EXCLUDED.is_default, updated_at = now()
         RETURNING id, type, holder_name, upi_masked, bank_last4, ifsc,
                   is_default, verification_status, created_at, updated_at`,
        [userId, input.type, input.holder_name,
         upiId ? maskUpi(upiId) : null, upiId ? hash(upiId) : null,
         input.type === "bank" ? input.bank_last4 : null,
         input.type === "bank" ? input.ifsc : null, isDefault]
      );
      await client.query("COMMIT");
      const r = result.rows[0] as Record<string, unknown>;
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
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteMethod(userId: string, id: string): Promise<{ deleted: true }> {
    const result = await this.pool.query(
      "DELETE FROM payout_methods WHERE user_id = $1 AND id = $2 RETURNING id",
      [userId, id]);
    if (!result.rows[0]) {
      throw new ApiError(404, "PAYOUT_METHOD_NOT_FOUND", "Payment method not found");
    }
    return { deleted: true };
  }

  async upsertBilling(userId: string, input: BillingInput): Promise<BillingProfile> {
    const gstin = input.gstin?.toUpperCase();
    const result = await this.pool.query(
      `INSERT INTO employer_billing_profiles
         (user_id, billing_name, gstin_masked, gstin_hash)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO UPDATE SET
         billing_name = EXCLUDED.billing_name,
         gstin_masked = EXCLUDED.gstin_masked,
         gstin_hash = EXCLUDED.gstin_hash, updated_at = now()
       RETURNING billing_name, gstin_masked, verification_status, updated_at`,
      [userId, input.billing_name,
       gstin ? maskGstin(gstin) : null, gstin ? hash(gstin) : null]
    );
    const r = result.rows[0] as Record<string, unknown>;
    return {
      billing_name: String(r.billing_name),
      gstin_masked: r.gstin_masked ? String(r.gstin_masked) : null,
      verification_status: r.verification_status as BillingProfile["verification_status"],
      updated_at: new Date(r.updated_at as string).toISOString()
    };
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
  billing = new Map<string, BillingProfile>();

  async getDetails(userId: string): Promise<PaymentDetails> {
    return {
      payments_status: "coming_soon",
      payout_methods: [...this.methods.values()]
        .filter((m) => m.user_id === userId)
        .sort((a, b) => Number(b.is_default) - Number(a.is_default))
        .map(publicMethod),
      billing: this.billing.get(userId) ?? null
    };
  }

  async upsertMethod(userId: string, input: PayoutMethodInput): Promise<PayoutMethod> {
    const mine = [...this.methods.values()].filter((m) => m.user_id === userId);
    const isDefault = input.is_default ?? mine.length === 0;
    if (isDefault) mine.forEach((m) => { m.is_default = false; });
    const upiId = input.type === "upi" ? input.upi_id.toLowerCase() : null;
    const upiHash = upiId ? hash(upiId) : null;
    const existing = upiHash
      ? mine.find((m) => m.upi_hash === upiHash) : undefined;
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
    return { deleted: true };
  }

  async upsertBilling(userId: string, input: BillingInput): Promise<BillingProfile> {
    const profile: BillingProfile = {
      billing_name: input.billing_name,
      gstin_masked: input.gstin ? maskGstin(input.gstin.toUpperCase()) : null,
      verification_status: "pending",
      updated_at: new Date().toISOString()
    };
    this.billing.set(userId, profile);
    return profile;
  }

  async deleteBilling(userId: string): Promise<{ deleted: true }> {
    this.billing.delete(userId);
    return { deleted: true };
  }
}
