import { randomInt, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";
import { normalizeCategory } from "../jobs/categories";
import { assertNoContactDetails } from "../jobs/contact-filter";
import { escapeLike } from "../jobs/jobs.repository";
import type { CoinPlan } from "./plans";

/**
 * Connects + referral coins (migration 0020).
 *
 * Rules:
 *   - every user has one referral_code and may redeem someone else's
 *     code once ever: referrer +50 coins, referee +20 coins;
 *   - 10 coins exchange for 1 connect;
 *   - every wallet starts with 5 connects (starter grant);
 *   - a worker sending a connect request to a client (an employer
 *     with at least one open job) spends 1 connect; the client
 *     accepting keeps the spend, declining refunds it.
 *
 * Coins/connects are in-app credits only — no money moves and
 * neither is cash-redeemable. Every balance change is a wallet update
 * plus a connect_ledger row in the same transaction, with user and
 * wallet rows locked FOR UPDATE so parallel taps cannot double-spend,
 * double-redeem or double-refund. Phone numbers never leave this
 * module: clients are discovered by public profile fields only, and
 * contact details stay behind the existing post-hire reveal.
 */

export const STARTER_CONNECTS = 5;
export const CONNECT_COST = 1;
export const COINS_PER_CONNECT = 10;
export const REFERRER_COINS = 50;
export const REFEREE_COINS = 20;
export const MAX_EXCHANGE_CONNECTS = 100;

export type ConnectRequestStatus = "pending" | "accepted" | "declined";
export type LedgerKind =
  | "starter_grant" | "referral_referrer" | "referral_referee"
  | "coin_exchange" | "connect_sent" | "connect_refund" | "coin_purchase";

export interface Balances {
  coins: number;
  connects: number;
  referral_code: string;
}

export interface ConnectRequest {
  id: string;
  worker_id: string;
  worker_name: string | null;
  client_id: string;
  client_name: string | null;
  job_id: string | null;
  job_title: string | null;
  message: string | null;
  status: ConnectRequestStatus;
  cost_connects: number;
  refunded: boolean;
  created_at: string;
  responded_at: string | null;
}

export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  coins_delta: number;
  connects_delta: number;
  balance_coins_after: number;
  balance_connects_after: number;
  related_user_id: string | null;
  connect_request_id: string | null;
  created_at: string;
}

export interface MyConnects extends Balances {
  rates: {
    starter_connects: number;
    connect_cost: number;
    coins_per_connect: number;
    referrer_coins: number;
    referee_coins: number;
  };
  referral: {
    /** True once this user has redeemed someone else's code. */
    redeemed: boolean;
    redeemed_at: string | null;
    /** How many users redeemed this user's code. */
    referrals_count: number;
    coins_earned_as_referrer: number;
  };
  /** Requests sent to me as a client, newest first. */
  incoming: ConnectRequest[];
  /** Requests I sent as a worker, newest first. */
  outgoing: ConnectRequest[];
  ledger: LedgerEntry[];
}

export interface RedeemResult extends Balances {
  referrer_name: string | null;
  coins_awarded: number;
  referrer_coins_awarded: number;
}

export interface SendConnectResult extends Balances {
  request: ConnectRequest;
}

export interface RespondResult {
  request: ConnectRequest;
  /** Connects refunded to the worker by this response (0 or 1). */
  refunded_connects: number;
}

export interface DiscoverClient {
  id: string;
  display_name: string | null;
  employer_type: string | null;
  business_category: string | null;
  area: string | null;
  rating_avg: number | null;
  rating_count: number;
  open_jobs_count: number;
  categories: string[];
  latest_open_job: {
    id: string;
    title: string;
    category: string;
    area: string;
    pay_amount_paise: number;
    pay_period: string;
    created_at: string;
  } | null;
  /** My latest request to this client, if any. */
  connect_status: ConnectRequestStatus | null;
  can_connect: boolean;
}

export interface CoinPurchase {
  id: string;
  plan_id: string;
  coins: number;
  amount_paise: number;
  currency: string;
  status: "pending" | "paid" | "failed";
  provider: string;
  provider_payment_id: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface ConfirmPurchaseResult {
  purchase: CoinPurchase;
  coins: number;
  connects: number;
  /** True when this payment was already credited (webhook replay). */
  already_credited: boolean;
}

export interface ListClientsQuery {
  q?: string;
  category?: string;
  area?: string;
  limit: number;
  offset: number;
}

export interface ConnectsRepository {
  getMine(userId: string, ledgerLimit: number): Promise<MyConnects>;
  redeemReferral(userId: string, code: string): Promise<RedeemResult>;
  exchangeCoins(userId: string, connects: number): Promise<Balances>;
  sendConnect(
    workerId: string,
    clientId: string,
    input: { jobId?: string; message?: string }
  ): Promise<SendConnectResult>;
  respond(
    clientId: string,
    requestId: string,
    decision: "accepted" | "declined"
  ): Promise<RespondResult>;
  listClients(
    workerId: string,
    query: ListClientsQuery
  ): Promise<DiscoverClient[]>;
  /** Create a pending order. Never credits coins. */
  createCoinPurchase(
    userId: string, plan: CoinPlan, provider: string,
    idempotencyKey: string
  ): Promise<CoinPurchase>;
  /** Credit coins for a provider-confirmed payment, exactly once. */
  confirmCoinPurchase(
    orderId: string, paymentId: string, amountPaise: number
  ): Promise<ConfirmPurchaseResult>;
}

// Unambiguous alphabet (no 0/O, 1/I/L) so codes survive being read
// aloud or copied from a screenshot.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const REFERRAL_CODE_RE = /^[A-Z0-9]{6,12}$/;

export function generateReferralCode(): string {
  let code = "";
  for (let i = 0; i < 10; i++) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

/** Accept codes as users paste them: any case, spaces/hyphens ignored. */
export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]+/g, "");
}

const accountGone = () =>
  new ApiError(401, "UNAUTHORISED", "Sign in to continue");

type Row = Record<string, unknown>;

function iso(value: unknown): string {
  return new Date(value as string).toISOString();
}
function isoOrNull(value: unknown): string | null {
  return value ? iso(value) : null;
}
function strOrNull(value: unknown): string | null {
  return value ? String(value) : null;
}

function toRequest(row: Row): ConnectRequest {
  return {
    id: String(row.id),
    worker_id: String(row.worker_id),
    worker_name: strOrNull(row.worker_name),
    client_id: String(row.client_id),
    client_name: strOrNull(row.client_name),
    job_id: strOrNull(row.job_id),
    job_title: strOrNull(row.job_title),
    message: strOrNull(row.message),
    status: String(row.status) as ConnectRequestStatus,
    cost_connects: Number(row.cost_connects ?? CONNECT_COST),
    refunded: Boolean(row.refunded_at),
    created_at: iso(row.created_at),
    responded_at: isoOrNull(row.responded_at)
  };
}

function toLedgerEntry(row: Row): LedgerEntry {
  return {
    id: String(row.id),
    kind: String(row.kind) as LedgerKind,
    coins_delta: Number(row.coins_delta),
    connects_delta: Number(row.connects_delta),
    balance_coins_after: Number(row.balance_coins_after),
    balance_connects_after: Number(row.balance_connects_after),
    related_user_id: strOrNull(row.related_user_id),
    connect_request_id: strOrNull(row.connect_request_id),
    created_at: iso(row.created_at)
  };
}

function toCoinPurchase(row: Row): CoinPurchase {
  return {
    id: String(row.id),
    plan_id: String(row.plan_id),
    coins: Number(row.coins),
    amount_paise: Number(row.amount_paise),
    currency: String(row.currency ?? "INR"),
    status: String(row.status) as CoinPurchase["status"],
    provider: String(row.provider),
    provider_payment_id: strOrNull(row.provider_payment_id),
    created_at: iso(row.created_at),
    paid_at: isoOrNull(row.paid_at)
  };
}

const REQUEST_SELECT = `
  SELECT r.id, r.worker_id, r.client_id, r.job_id, r.message, r.status,
         r.cost_connects, r.refunded_at, r.created_at, r.responded_at,
         w.display_name AS worker_name,
         COALESCE(ep.public_name, c.display_name) AS client_name,
         j.title AS job_title
  FROM connect_requests r
  JOIN users w ON w.id = r.worker_id
  JOIN users c ON c.id = r.client_id
  LEFT JOIN employer_profiles ep ON ep.user_id = r.client_id
  LEFT JOIN jobs j ON j.id = r.job_id`;

interface Account {
  userId: string;
  role: string;
  referralCode: string;
  coins: number;
  connects: number;
}

function balancesOf(account: Account): Balances {
  return {
    coins: account.coins,
    connects: account.connects,
    referral_code: account.referralCode
  };
}

function pgError(error: unknown): { code?: string; constraint?: string } {
  return (error ?? {}) as { code?: string; constraint?: string };
}

export class PgConnectsRepository implements ConnectsRepository {
  constructor(private pool: DbPool) {}

  /**
   * Run fn in one transaction. A referral-code collision on the
   * unique index (two users lazily minting codes, astronomically
   * unlikely but possible) retries the whole transaction with a
   * fresh code; every other error rolls back and propagates.
   */
  private async withTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const client = await this.pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        const { code, constraint } = pgError(error);
        if (
          code === "23505" &&
          constraint === "users_referral_code_unique" &&
          attempt < 4
        ) {
          continue;
        }
        throw error;
      } finally {
        client.release();
      }
    }
  }

  /** Lock user rows in id order (deadlock-free) and reject deleted. */
  private async lockUsers(
    client: PoolClient,
    userIds: string[]
  ): Promise<Map<string, Row>> {
    const ids = [...new Set(userIds)].sort();
    const result = await client.query(
      `SELECT id, role, display_name, referral_code FROM users
       WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL
       ORDER BY id FOR UPDATE`,
      [ids]
    );
    const byId = new Map<string, Row>();
    for (const row of result.rows as Row[]) byId.set(String(row.id), row);
    return byId;
  }

  /**
   * Wallet + referral code for a user whose row is already locked,
   * creating both (with the starter grant) on first use. The wallet
   * row is returned locked FOR UPDATE.
   */
  private async ensureAccount(
    client: PoolClient,
    userRow: Row
  ): Promise<Account> {
    const userId = String(userRow.id);
    const inserted = await client.query(
      `INSERT INTO connect_wallets (user_id, coins, connects)
       VALUES ($1, 0, $2) ON CONFLICT (user_id) DO NOTHING
       RETURNING coins, connects`,
      [userId, STARTER_CONNECTS]
    );
    if (inserted.rows[0]) {
      await this.insertLedger(client, {
        userId,
        kind: "starter_grant",
        coinsDelta: 0,
        connectsDelta: STARTER_CONNECTS,
        coinsAfter: 0,
        connectsAfter: STARTER_CONNECTS
      });
    }
    const wallet = await client.query(
      `SELECT coins, connects FROM connect_wallets
       WHERE user_id = $1 FOR UPDATE`,
      [userId]
    );
    let referralCode = strOrNull(userRow.referral_code);
    if (!referralCode) {
      referralCode = generateReferralCode();
      await client.query(
        `UPDATE users SET referral_code = $2, updated_at = now()
         WHERE id = $1 AND referral_code IS NULL`,
        [userId, referralCode]
      );
    }
    return {
      userId,
      role: String(userRow.role),
      referralCode,
      coins: Number(wallet.rows[0].coins),
      connects: Number(wallet.rows[0].connects)
    };
  }

  private async ensureSelf(
    client: PoolClient,
    userId: string
  ): Promise<Account> {
    const users = await this.lockUsers(client, [userId]);
    const row = users.get(userId);
    if (!row) throw accountGone();
    return this.ensureAccount(client, row);
  }

  /** Apply a signed movement to a locked wallet and log it. */
  private async applyMovement(
    client: PoolClient,
    account: Account,
    movement: {
      kind: LedgerKind;
      coinsDelta: number;
      connectsDelta: number;
      relatedUserId?: string;
      connectRequestId?: string;
    }
  ): Promise<void> {
    account.coins += movement.coinsDelta;
    account.connects += movement.connectsDelta;
    await client.query(
      `UPDATE connect_wallets
       SET coins = $2, connects = $3, updated_at = now()
       WHERE user_id = $1`,
      [account.userId, account.coins, account.connects]
    );
    await this.insertLedger(client, {
      userId: account.userId,
      kind: movement.kind,
      coinsDelta: movement.coinsDelta,
      connectsDelta: movement.connectsDelta,
      coinsAfter: account.coins,
      connectsAfter: account.connects,
      relatedUserId: movement.relatedUserId,
      connectRequestId: movement.connectRequestId
    });
  }

  private async insertLedger(
    client: PoolClient,
    entry: {
      userId: string;
      kind: LedgerKind;
      coinsDelta: number;
      connectsDelta: number;
      coinsAfter: number;
      connectsAfter: number;
      relatedUserId?: string;
      connectRequestId?: string;
    }
  ): Promise<void> {
    await client.query(
      `INSERT INTO connect_ledger (
         user_id, kind, coins_delta, connects_delta,
         balance_coins_after, balance_connects_after,
         related_user_id, connect_request_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        entry.userId, entry.kind, entry.coinsDelta, entry.connectsDelta,
        entry.coinsAfter, entry.connectsAfter,
        entry.relatedUserId ?? null, entry.connectRequestId ?? null
      ]
    );
  }

  async getMine(userId: string, ledgerLimit: number): Promise<MyConnects> {
    const limit = Math.min(Math.max(ledgerLimit, 1), 100);
    // Ensuring the account is a write (starter grant + code on first
    // use), so the whole read runs in one transaction and the
    // balances, requests and ledger are one consistent snapshot.
    return this.withTx(async (client) => {
      const account = await this.ensureSelf(client, userId);
      const referral = await client.query(
        `SELECT
           (SELECT created_at FROM referral_redemptions
             WHERE referee_id = $1) AS redeemed_at,
           (SELECT count(*)::int FROM referral_redemptions
             WHERE referrer_id = $1) AS referrals_count,
           (SELECT COALESCE(sum(referrer_coins), 0)::int
              FROM referral_redemptions
             WHERE referrer_id = $1) AS coins_earned`,
        [userId]
      );
      const incoming = await client.query(
        `${REQUEST_SELECT}
         WHERE r.client_id = $1
         ORDER BY (r.status = 'pending') DESC, r.created_at DESC, r.id DESC
         LIMIT 50`,
        [userId]
      );
      const outgoing = await client.query(
        `${REQUEST_SELECT}
         WHERE r.worker_id = $1
         ORDER BY (r.status = 'pending') DESC, r.created_at DESC, r.id DESC
         LIMIT 50`,
        [userId]
      );
      const ledger = await client.query(
        `SELECT id, kind, coins_delta, connects_delta,
                balance_coins_after, balance_connects_after,
                related_user_id, connect_request_id, created_at
         FROM connect_ledger WHERE user_id = $1
         ORDER BY created_at DESC, id DESC LIMIT $2`,
        [userId, limit]
      );
      const ref = referral.rows[0] as Row;
      return {
        ...balancesOf(account),
        rates: {
          starter_connects: STARTER_CONNECTS,
          connect_cost: CONNECT_COST,
          coins_per_connect: COINS_PER_CONNECT,
          referrer_coins: REFERRER_COINS,
          referee_coins: REFEREE_COINS
        },
        referral: {
          redeemed: Boolean(ref.redeemed_at),
          redeemed_at: isoOrNull(ref.redeemed_at),
          referrals_count: Number(ref.referrals_count ?? 0),
          coins_earned_as_referrer: Number(ref.coins_earned ?? 0)
        },
        incoming: (incoming.rows as Row[]).map(toRequest),
        outgoing: (outgoing.rows as Row[]).map(toRequest),
        ledger: (ledger.rows as Row[]).map(toLedgerEntry)
      };
    });
  }

  async redeemReferral(userId: string, rawCode: string): Promise<RedeemResult> {
    const code = normalizeReferralCode(rawCode);
    if (!REFERRAL_CODE_RE.test(code)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid referral code");
    }
    return this.withTx(async (client) => {
      const found = await client.query(
        `SELECT id FROM users
         WHERE referral_code = $1 AND deleted_at IS NULL`,
        [code]
      );
      if (!found.rows[0]) {
        throw new ApiError(
          404, "REFERRAL_CODE_NOT_FOUND", "That referral code was not found");
      }
      const referrerId = String(found.rows[0].id);
      if (referrerId === userId) {
        throw new ApiError(
          400, "REFERRAL_SELF", "You cannot redeem your own referral code");
      }
      const users = await this.lockUsers(client, [userId, referrerId]);
      const refereeRow = users.get(userId);
      const referrerRow = users.get(referrerId);
      if (!refereeRow) throw accountGone();
      if (!referrerRow) {
        throw new ApiError(
          404, "REFERRAL_CODE_NOT_FOUND", "That referral code was not found");
      }
      const already = await client.query(
        "SELECT 1 FROM referral_redemptions WHERE referee_id = $1",
        [userId]
      );
      if (already.rows[0]) {
        throw new ApiError(
          409, "REFERRAL_ALREADY_REDEEMED",
          "You have already redeemed a referral code");
      }
      // Wallets in id order too, matching the user-row lock order.
      const accounts = new Map<string, Account>();
      for (const id of [userId, referrerId].sort()) {
        accounts.set(id, await this.ensureAccount(client, users.get(id)!));
      }
      try {
        await client.query(
          `INSERT INTO referral_redemptions (
             referee_id, referrer_id, referral_code,
             referrer_coins, referee_coins
           ) VALUES ($1, $2, $3, $4, $5)`,
          [userId, referrerId, code, REFERRER_COINS, REFEREE_COINS]
        );
      } catch (error) {
        // Belt and braces behind the check above: the PK is the
        // once-ever guarantee if two redeems race past the SELECT.
        if (pgError(error).code === "23505") {
          throw new ApiError(
            409, "REFERRAL_ALREADY_REDEEMED",
            "You have already redeemed a referral code");
        }
        throw error;
      }
      await this.applyMovement(client, accounts.get(referrerId)!, {
        kind: "referral_referrer",
        coinsDelta: REFERRER_COINS,
        connectsDelta: 0,
        relatedUserId: userId
      });
      const referee = accounts.get(userId)!;
      await this.applyMovement(client, referee, {
        kind: "referral_referee",
        coinsDelta: REFEREE_COINS,
        connectsDelta: 0,
        relatedUserId: referrerId
      });
      return {
        ...balancesOf(referee),
        referrer_name: strOrNull(referrerRow.display_name),
        coins_awarded: REFEREE_COINS,
        referrer_coins_awarded: REFERRER_COINS
      };
    });
  }

  async exchangeCoins(userId: string, connects: number): Promise<Balances> {
    if (
      !Number.isInteger(connects) ||
      connects < 1 ||
      connects > MAX_EXCHANGE_CONNECTS
    ) {
      throw new ApiError(
        400, "VALIDATION_ERROR",
        `Exchange between 1 and ${MAX_EXCHANGE_CONNECTS} connects at a time`);
    }
    const cost = connects * COINS_PER_CONNECT;
    return this.withTx(async (client) => {
      const account = await this.ensureSelf(client, userId);
      if (account.coins < cost) {
        throw new ApiError(
          409, "INSUFFICIENT_COINS",
          `${connects} connect${connects === 1 ? "" : "s"} cost ${cost} coins; ` +
            `you have ${account.coins}`);
      }
      await this.applyMovement(client, account, {
        kind: "coin_exchange",
        coinsDelta: -cost,
        connectsDelta: connects
      });
      return balancesOf(account);
    });
  }

  async sendConnect(
    workerId: string,
    clientId: string,
    input: { jobId?: string; message?: string }
  ): Promise<SendConnectResult> {
    if (workerId === clientId) {
      throw new ApiError(400, "CONNECT_SELF", "You cannot connect to yourself");
    }
    const message = input.message?.trim() ? input.message.trim() : undefined;
    if (message && message.length > 300) {
      throw new ApiError(
        400, "VALIDATION_ERROR", "Message must be at most 300 characters");
    }
    // Pre-hire contact rules apply here too: no phone/email/handles
    // in the intro message (same filter as job posts).
    assertNoContactDetails(message);
    return this.withTx(async (client) => {
      const users = await this.lockUsers(client, [workerId, clientId]);
      const workerRow = users.get(workerId);
      if (!workerRow) throw accountGone();
      const clientRow = users.get(clientId);
      if (!clientRow || !["employer", "both"].includes(String(clientRow.role))) {
        throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
      }
      if (!["worker", "both"].includes(String(workerRow.role))) {
        throw new ApiError(
          403, "FORBIDDEN", "Only workers can send connect requests");
      }
      const blocked = await client.query(
        `SELECT 1 FROM blocks
         WHERE (blocker_id = $1 AND blocked_id = $2)
            OR (blocker_id = $2 AND blocked_id = $1)`,
        [workerId, clientId]
      );
      if (blocked.rows[0]) {
        throw new ApiError(
          403, "BLOCKED", "Connecting is not available with this user");
      }
      if (input.jobId) {
        const job = await client.query(
          `SELECT id FROM jobs
           WHERE id = $1 AND employer_id = $2 AND status = 'open'
             AND deleted_at IS NULL`,
          [input.jobId, clientId]
        );
        if (!job.rows[0]) {
          throw new ApiError(
            404, "JOB_NOT_FOUND", "That open job was not found for this client");
        }
      } else {
        // Discover only lists employers with open jobs; sending
        // follows the same rule so connects are spent on clients
        // who are actually hiring.
        const open = await client.query(
          `SELECT 1 FROM jobs
           WHERE employer_id = $1 AND status = 'open' AND deleted_at IS NULL
           LIMIT 1`,
          [clientId]
        );
        if (!open.rows[0]) {
          throw new ApiError(
            409, "CLIENT_NOT_HIRING",
            "This client has no open jobs right now");
        }
      }
      const existing = await client.query(
        `SELECT status FROM connect_requests
         WHERE worker_id = $1 AND client_id = $2
           AND status IN ('pending', 'accepted')
         ORDER BY created_at DESC LIMIT 1`,
        [workerId, clientId]
      );
      if (existing.rows[0]) {
        throw new ApiError(
          409,
          existing.rows[0].status === "accepted"
            ? "ALREADY_CONNECTED"
            : "CONNECT_ALREADY_PENDING",
          existing.rows[0].status === "accepted"
            ? "You are already connected with this client"
            : "You already have a pending connect request to this client");
      }
      const account = await this.ensureAccount(client, workerRow);
      if (account.connects < CONNECT_COST) {
        throw new ApiError(
          409, "INSUFFICIENT_CONNECTS",
          "You have no connects left. Exchange coins or invite friends " +
            "with your referral code to earn more.");
      }
      let requestId: string;
      try {
        const inserted = await client.query(
          `INSERT INTO connect_requests (
             worker_id, client_id, job_id, message, cost_connects
           ) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [workerId, clientId, input.jobId ?? null, message ?? null, CONNECT_COST]
        );
        requestId = String(inserted.rows[0].id);
      } catch (error) {
        if (pgError(error).code === "23505") {
          throw new ApiError(
            409, "CONNECT_ALREADY_PENDING",
            "You already have a pending connect request to this client");
        }
        throw error;
      }
      await this.applyMovement(client, account, {
        kind: "connect_sent",
        coinsDelta: 0,
        connectsDelta: -CONNECT_COST,
        relatedUserId: clientId,
        connectRequestId: requestId
      });
      const created = await client.query(
        `${REQUEST_SELECT} WHERE r.id = $1`, [requestId]);
      return {
        ...balancesOf(account),
        request: toRequest(created.rows[0] as Row)
      };
    });
  }

  async respond(
    clientId: string,
    requestId: string,
    decision: "accepted" | "declined"
  ): Promise<RespondResult> {
    return this.withTx(async (client) => {
      const locked = await client.query(
        `SELECT id, worker_id, client_id, status FROM connect_requests
         WHERE id = $1 FOR UPDATE`,
        [requestId]
      );
      const row = locked.rows[0] as Row | undefined;
      // Not addressed to me reads as not found: request ids of other
      // clients' inboxes are not confirmable.
      if (!row || String(row.client_id) !== clientId) {
        throw new ApiError(
          404, "CONNECT_REQUEST_NOT_FOUND", "Connect request not found");
      }
      const status = String(row.status) as ConnectRequestStatus;
      if (status !== "pending") {
        if (status === decision) {
          // Idempotent replay (weak-network retry): same answer, and
          // a repeated decline must not refund twice.
          const current = await client.query(
            `${REQUEST_SELECT} WHERE r.id = $1`, [requestId]);
          return { request: toRequest(current.rows[0] as Row), refunded_connects: 0 };
        }
        throw new ApiError(
          409, "CONNECT_ALREADY_RESPONDED",
          `This request was already ${status}`);
      }
      await client.query(
        `UPDATE connect_requests
         SET status = $2, responded_at = now(), updated_at = now(),
             refunded_at = CASE WHEN $2 = 'declined' THEN now()
                                ELSE refunded_at END
         WHERE id = $1`,
        [requestId, decision]
      );
      let refunded = 0;
      if (decision === "declined") {
        const workerId = String(row.worker_id);
        const users = await this.lockUsers(client, [workerId]);
        const workerRow = users.get(workerId);
        if (workerRow) {
          const account = await this.ensureAccount(client, workerRow);
          await this.applyMovement(client, account, {
            kind: "connect_refund",
            coinsDelta: 0,
            connectsDelta: CONNECT_COST,
            relatedUserId: clientId,
            connectRequestId: requestId
          });
          refunded = CONNECT_COST;
        }
        // Deleted worker: nothing to refund into; refunded_at above
        // still records that the spend was returned/forgiven.
      }
      const updated = await client.query(
        `${REQUEST_SELECT} WHERE r.id = $1`, [requestId]);
      return {
        request: toRequest(updated.rows[0] as Row),
        refunded_connects: refunded
      };
    });
  }

  async createCoinPurchase(
    userId: string, plan: CoinPlan, provider: string,
    idempotencyKey: string
  ): Promise<CoinPurchase> {
    return this.withTx(async (client) => {
      await this.ensureSelf(client, userId);
      const inserted = await client.query(
        `INSERT INTO coin_purchases (
           user_id, plan_id, coins, amount_paise, currency,
           provider, idempotency_key
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (user_id, idempotency_key) DO NOTHING
         RETURNING *`,
        [userId, plan.id, plan.total_coins, plan.price_paise,
         plan.currency, provider, idempotencyKey]
      );
      const row = (inserted.rows[0] ?? (await client.query(
        `SELECT * FROM coin_purchases
         WHERE user_id = $1 AND idempotency_key = $2`,
        [userId, idempotencyKey]
      )).rows[0]) as Row;
      if (String(row.plan_id) !== plan.id) {
        throw new ApiError(
          409, "IDEMPOTENCY_KEY_REUSED",
          "That purchase key was already used for a different plan");
      }
      return toCoinPurchase(row);
    });
  }

  async confirmCoinPurchase(
    orderId: string, paymentId: string, amountPaise: number
  ): Promise<ConfirmPurchaseResult> {
    return this.withTx(async (client) => {
      const locked = await client.query(
        `SELECT * FROM coin_purchases WHERE id = $1 FOR UPDATE`, [orderId]);
      const row = locked.rows[0] as Row | undefined;
      if (!row) {
        throw new ApiError(404, "PURCHASE_NOT_FOUND", "Purchase not found");
      }
      if (Number(row.amount_paise) !== amountPaise) {
        throw new ApiError(
          400, "PURCHASE_AMOUNT_MISMATCH",
          "Paid amount does not match the order amount");
      }
      const userId = String(row.user_id);
      const users = await this.lockUsers(client, [userId]);
      const userRow = users.get(userId);
      if (!userRow) throw accountGone();
      const account = await this.ensureAccount(client, userRow);
      if (String(row.status) === "paid") {
        if (String(row.provider_payment_id) !== paymentId) {
          throw new ApiError(
            409, "PURCHASE_ALREADY_PAID",
            "This order was already paid with a different payment");
        }
        // Webhook replay: already credited, do not credit twice.
        return {
          purchase: toCoinPurchase(row), coins: account.coins,
          connects: account.connects, already_credited: true
        };
      }
      if (String(row.status) !== "pending") {
        throw new ApiError(
          409, "PURCHASE_NOT_PENDING", "This order cannot be paid");
      }
      await this.applyMovement(client, account, {
        kind: "coin_purchase",
        coinsDelta: Number(row.coins),
        connectsDelta: 0
      });
      const updated = await client.query(
        `UPDATE coin_purchases
         SET status = 'paid', provider_payment_id = $2,
             paid_at = now(), updated_at = now()
         WHERE id = $1 RETURNING *`,
        [orderId, paymentId]
      );
      return {
        purchase: toCoinPurchase(updated.rows[0] as Row),
        coins: account.coins, connects: account.connects,
        already_credited: false
      };
    });
  }

  async listClients(
    workerId: string,
    query: ListClientsQuery
  ): Promise<DiscoverClient[]> {
    const limit = Math.min(Math.max(query.limit, 1), 50);
    const offset = Math.max(query.offset, 0);
    const params: unknown[] = [workerId];
    const filters: string[] = [];
    if (query.category) {
      params.push(normalizeCategory(query.category));
      filters.push(
        `EXISTS (SELECT 1 FROM jobs cj
                 WHERE cj.employer_id = u.id AND cj.status = 'open'
                   AND cj.deleted_at IS NULL AND cj.category = $${params.length})`
      );
    }
    if (query.area) {
      params.push(`%${escapeLike(query.area)}%`);
      filters.push(
        `(u.area ILIKE $${params.length} OR ep.locality ILIKE $${params.length})`
      );
    }
    if (query.q) {
      params.push(`%${escapeLike(query.q)}%`);
      const p = params.length;
      filters.push(
        `(COALESCE(ep.public_name, u.display_name) ILIKE $${p}
          OR ep.business_category ILIKE $${p}
          OR u.area ILIKE $${p} OR ep.locality ILIKE $${p})`
      );
    }
    params.push(limit, offset);
    const result = await this.pool.query(
      `SELECT u.id,
              COALESCE(ep.public_name, u.display_name) AS display_name,
              ep.employer_type, ep.business_category,
              COALESCE(ep.locality, u.area) AS area,
              u.rating_avg, u.rating_count,
              agg.open_jobs_count, agg.categories,
              latest.id AS job_id, latest.title AS job_title,
              latest.category AS job_category, latest.area AS job_area,
              latest.pay_amount_paise, latest.pay_period,
              latest.created_at AS job_created_at,
              mine.status AS connect_status
       FROM users u
       LEFT JOIN employer_profiles ep ON ep.user_id = u.id
       JOIN LATERAL (
         SELECT count(*)::int AS open_jobs_count,
                COALESCE(array_agg(DISTINCT j.category), '{}') AS categories
         FROM jobs j
         WHERE j.employer_id = u.id AND j.status = 'open'
           AND j.deleted_at IS NULL
       ) agg ON agg.open_jobs_count > 0
       LEFT JOIN LATERAL (
         SELECT j.id, j.title, j.category, j.area, j.pay_amount_paise,
                j.pay_period, j.created_at
         FROM jobs j
         WHERE j.employer_id = u.id AND j.status = 'open'
           AND j.deleted_at IS NULL
         ORDER BY j.created_at DESC, j.id DESC LIMIT 1
       ) latest ON true
       LEFT JOIN LATERAL (
         SELECT r.status FROM connect_requests r
         WHERE r.worker_id = $1 AND r.client_id = u.id
         ORDER BY r.created_at DESC, r.id DESC LIMIT 1
       ) mine ON true
       WHERE u.id <> $1 AND u.deleted_at IS NULL
         AND u.role IN ('employer', 'both')
         AND NOT EXISTS (
           SELECT 1 FROM blocks b
           WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
              OR (b.blocker_id = u.id AND b.blocked_id = $1))
         ${filters.length ? `AND ${filters.join(" AND ")}` : ""}
       ORDER BY agg.open_jobs_count DESC, latest.created_at DESC, u.id DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return (result.rows as Row[]).map((row) => {
      const status = strOrNull(row.connect_status) as
        ConnectRequestStatus | null;
      return {
        id: String(row.id),
        display_name: strOrNull(row.display_name),
        employer_type: strOrNull(row.employer_type),
        business_category: strOrNull(row.business_category),
        area: strOrNull(row.area),
        rating_avg: row.rating_avg === null || row.rating_avg === undefined
          ? null
          : Number(row.rating_avg),
        rating_count: Number(row.rating_count ?? 0),
        open_jobs_count: Number(row.open_jobs_count ?? 0),
        categories: (Array.isArray(row.categories) ? row.categories : [])
          .map((c) => normalizeCategory(String(c))),
        latest_open_job: row.job_id
          ? {
              id: String(row.job_id),
              title: String(row.job_title),
              category: normalizeCategory(String(row.job_category)),
              area: String(row.job_area),
              pay_amount_paise: Number(row.pay_amount_paise),
              pay_period: String(row.pay_period),
              created_at: iso(row.job_created_at)
            }
          : null,
        connect_status: status,
        can_connect: status === null || status === "declined"
      };
    });
  }
}

interface MemoryUser {
  id: string;
  role: "worker" | "employer" | "both";
  displayName: string | null;
  area: string | null;
  referralCode: string | null;
  coins: number;
  connects: number;
  walletCreated: boolean;
}

interface MemoryJob {
  id: string;
  employerId: string;
  title: string;
  category: string;
  area: string;
  payAmountPaise: number;
  payPeriod: string;
  status: string;
  createdAt: string;
}

/** In-memory twin for tests; same rules, balances and error codes. */
export class MemoryConnectsRepository implements ConnectsRepository {
  users = new Map<string, MemoryUser>();
  jobs: MemoryJob[] = [];
  blocks = new Set<string>(); // "blockerId:blockedId"
  private redemptions = new Map<
    string, { referrerId: string; createdAt: string }
  >();
  private requests: ConnectRequest[] = [];
  private purchases: Array<CoinPurchase & {
    userId: string; idempotencyKey: string;
  }> = [];
  private ledger: Array<LedgerEntry & { userId: string }> = [];

  addUser(input: {
    id: string;
    role: MemoryUser["role"];
    displayName?: string | null;
    area?: string | null;
    referralCode?: string | null;
  }): void {
    this.users.set(input.id, {
      id: input.id,
      role: input.role,
      displayName: input.displayName ?? null,
      area: input.area ?? null,
      referralCode: input.referralCode ?? null,
      coins: 0,
      connects: 0,
      walletCreated: false
    });
  }

  addJob(job: MemoryJob): void {
    this.jobs.push(job);
  }

  private ensure(userId: string): MemoryUser {
    const user = this.users.get(userId);
    if (!user) throw accountGone();
    if (!user.walletCreated) {
      user.walletCreated = true;
      user.connects = STARTER_CONNECTS;
      this.log(user, "starter_grant", 0, STARTER_CONNECTS);
    }
    if (!user.referralCode) {
      let code = generateReferralCode();
      while ([...this.users.values()].some((u) => u.referralCode === code)) {
        code = generateReferralCode();
      }
      user.referralCode = code;
    }
    return user;
  }

  private log(
    user: MemoryUser,
    kind: LedgerKind,
    coinsDelta: number,
    connectsDelta: number,
    relatedUserId?: string,
    connectRequestId?: string
  ): void {
    this.ledger.unshift({
      id: randomUUID(),
      userId: user.id,
      kind,
      coins_delta: coinsDelta,
      connects_delta: connectsDelta,
      balance_coins_after: user.coins,
      balance_connects_after: user.connects,
      related_user_id: relatedUserId ?? null,
      connect_request_id: connectRequestId ?? null,
      created_at: new Date().toISOString()
    });
  }

  private balances(user: MemoryUser): Balances {
    return {
      coins: user.coins,
      connects: user.connects,
      referral_code: user.referralCode!
    };
  }

  async getMine(userId: string, ledgerLimit: number): Promise<MyConnects> {
    const user = this.ensure(userId);
    const redemption = this.redemptions.get(userId);
    const asReferrer = [...this.redemptions.values()]
      .filter((r) => r.referrerId === userId);
    const newestFirst = (a: ConnectRequest, b: ConnectRequest) =>
      Number(b.status === "pending") - Number(a.status === "pending") ||
      b.created_at.localeCompare(a.created_at);
    return {
      ...this.balances(user),
      rates: {
        starter_connects: STARTER_CONNECTS,
        connect_cost: CONNECT_COST,
        coins_per_connect: COINS_PER_CONNECT,
        referrer_coins: REFERRER_COINS,
        referee_coins: REFEREE_COINS
      },
      referral: {
        redeemed: Boolean(redemption),
        redeemed_at: redemption?.createdAt ?? null,
        referrals_count: asReferrer.length,
        coins_earned_as_referrer: asReferrer.length * REFERRER_COINS
      },
      incoming: this.requests
        .filter((r) => r.client_id === userId).sort(newestFirst).slice(0, 50),
      outgoing: this.requests
        .filter((r) => r.worker_id === userId).sort(newestFirst).slice(0, 50),
      ledger: this.ledger
        .filter((e) => e.userId === userId)
        .slice(0, Math.min(Math.max(ledgerLimit, 1), 100))
        .map((e) => ({
          id: e.id, kind: e.kind, coins_delta: e.coins_delta,
          connects_delta: e.connects_delta,
          balance_coins_after: e.balance_coins_after,
          balance_connects_after: e.balance_connects_after,
          related_user_id: e.related_user_id,
          connect_request_id: e.connect_request_id,
          created_at: e.created_at
        }))
    };
  }

  async redeemReferral(userId: string, rawCode: string): Promise<RedeemResult> {
    const code = normalizeReferralCode(rawCode);
    if (!REFERRAL_CODE_RE.test(code)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid referral code");
    }
    const referrer = [...this.users.values()]
      .find((u) => u.referralCode === code);
    if (!referrer) {
      throw new ApiError(
        404, "REFERRAL_CODE_NOT_FOUND", "That referral code was not found");
    }
    if (referrer.id === userId) {
      throw new ApiError(
        400, "REFERRAL_SELF", "You cannot redeem your own referral code");
    }
    const referee = this.ensure(userId);
    if (this.redemptions.has(userId)) {
      throw new ApiError(
        409, "REFERRAL_ALREADY_REDEEMED",
        "You have already redeemed a referral code");
    }
    this.ensure(referrer.id);
    this.redemptions.set(userId, {
      referrerId: referrer.id,
      createdAt: new Date().toISOString()
    });
    referrer.coins += REFERRER_COINS;
    this.log(referrer, "referral_referrer", REFERRER_COINS, 0, userId);
    referee.coins += REFEREE_COINS;
    this.log(referee, "referral_referee", REFEREE_COINS, 0, referrer.id);
    return {
      ...this.balances(referee),
      referrer_name: referrer.displayName,
      coins_awarded: REFEREE_COINS,
      referrer_coins_awarded: REFERRER_COINS
    };
  }

  async exchangeCoins(userId: string, connects: number): Promise<Balances> {
    if (
      !Number.isInteger(connects) ||
      connects < 1 ||
      connects > MAX_EXCHANGE_CONNECTS
    ) {
      throw new ApiError(
        400, "VALIDATION_ERROR",
        `Exchange between 1 and ${MAX_EXCHANGE_CONNECTS} connects at a time`);
    }
    const user = this.ensure(userId);
    const cost = connects * COINS_PER_CONNECT;
    if (user.coins < cost) {
      throw new ApiError(
        409, "INSUFFICIENT_COINS",
        `${connects} connect${connects === 1 ? "" : "s"} cost ${cost} coins; ` +
          `you have ${user.coins}`);
    }
    user.coins -= cost;
    user.connects += connects;
    this.log(user, "coin_exchange", -cost, connects);
    return this.balances(user);
  }

  async sendConnect(
    workerId: string,
    clientId: string,
    input: { jobId?: string; message?: string }
  ): Promise<SendConnectResult> {
    if (workerId === clientId) {
      throw new ApiError(400, "CONNECT_SELF", "You cannot connect to yourself");
    }
    const message = input.message?.trim() ? input.message.trim() : undefined;
    if (message && message.length > 300) {
      throw new ApiError(
        400, "VALIDATION_ERROR", "Message must be at most 300 characters");
    }
    assertNoContactDetails(message);
    const worker = this.ensure(workerId);
    const clientUser = this.users.get(clientId);
    if (!clientUser || !["employer", "both"].includes(clientUser.role)) {
      throw new ApiError(404, "CLIENT_NOT_FOUND", "Client not found");
    }
    if (!["worker", "both"].includes(worker.role)) {
      throw new ApiError(
        403, "FORBIDDEN", "Only workers can send connect requests");
    }
    if (
      this.blocks.has(`${workerId}:${clientId}`) ||
      this.blocks.has(`${clientId}:${workerId}`)
    ) {
      throw new ApiError(
        403, "BLOCKED", "Connecting is not available with this user");
    }
    const openJobs = this.jobs.filter(
      (j) => j.employerId === clientId && j.status === "open");
    const job = input.jobId
      ? openJobs.find((j) => j.id === input.jobId)
      : undefined;
    if (input.jobId && !job) {
      throw new ApiError(
        404, "JOB_NOT_FOUND", "That open job was not found for this client");
    }
    if (!input.jobId && openJobs.length === 0) {
      throw new ApiError(
        409, "CLIENT_NOT_HIRING", "This client has no open jobs right now");
    }
    const existing = this.requests.find(
      (r) => r.worker_id === workerId && r.client_id === clientId &&
        r.status !== "declined");
    if (existing) {
      throw new ApiError(
        409,
        existing.status === "accepted"
          ? "ALREADY_CONNECTED"
          : "CONNECT_ALREADY_PENDING",
        existing.status === "accepted"
          ? "You are already connected with this client"
          : "You already have a pending connect request to this client");
    }
    if (worker.connects < CONNECT_COST) {
      throw new ApiError(
        409, "INSUFFICIENT_CONNECTS",
        "You have no connects left. Exchange coins or invite friends " +
          "with your referral code to earn more.");
    }
    const request: ConnectRequest = {
      id: randomUUID(),
      worker_id: workerId,
      worker_name: worker.displayName,
      client_id: clientId,
      client_name: clientUser.displayName,
      job_id: job?.id ?? null,
      job_title: job?.title ?? null,
      message: message ?? null,
      status: "pending",
      cost_connects: CONNECT_COST,
      refunded: false,
      created_at: new Date().toISOString(),
      responded_at: null
    };
    this.requests.unshift(request);
    worker.connects -= CONNECT_COST;
    this.log(worker, "connect_sent", 0, -CONNECT_COST, clientId, request.id);
    return { ...this.balances(worker), request };
  }

  async respond(
    clientId: string,
    requestId: string,
    decision: "accepted" | "declined"
  ): Promise<RespondResult> {
    const request = this.requests.find((r) => r.id === requestId);
    if (!request || request.client_id !== clientId) {
      throw new ApiError(
        404, "CONNECT_REQUEST_NOT_FOUND", "Connect request not found");
    }
    if (request.status !== "pending") {
      if (request.status === decision) {
        return { request, refunded_connects: 0 };
      }
      throw new ApiError(
        409, "CONNECT_ALREADY_RESPONDED",
        `This request was already ${request.status}`);
    }
    request.status = decision;
    request.responded_at = new Date().toISOString();
    let refunded = 0;
    if (decision === "declined") {
      request.refunded = true;
      const worker = this.ensure(request.worker_id);
      worker.connects += CONNECT_COST;
      this.log(
        worker, "connect_refund", 0, CONNECT_COST, clientId, request.id);
      refunded = CONNECT_COST;
    }
    return { request, refunded_connects: refunded };
  }

  async createCoinPurchase(
    userId: string, plan: CoinPlan, provider: string,
    idempotencyKey: string
  ): Promise<CoinPurchase> {
    this.ensure(userId);
    const existing = this.purchases.find(
      (x) => x.userId === userId && x.idempotencyKey === idempotencyKey);
    if (existing) {
      if (existing.plan_id !== plan.id) {
        throw new ApiError(
          409, "IDEMPOTENCY_KEY_REUSED",
          "That purchase key was already used for a different plan");
      }
      return existing;
    }
    const purchase: CoinPurchase & {
      userId: string; idempotencyKey: string;
    } = {
      id: randomUUID(), plan_id: plan.id, coins: plan.total_coins,
      amount_paise: plan.price_paise, currency: plan.currency,
      status: "pending", provider, provider_payment_id: null,
      created_at: new Date().toISOString(), paid_at: null,
      userId, idempotencyKey
    };
    this.purchases.push(purchase);
    return purchase;
  }

  async confirmCoinPurchase(
    orderId: string, paymentId: string, amountPaise: number
  ): Promise<ConfirmPurchaseResult> {
    const purchase = this.purchases.find((x) => x.id === orderId);
    if (!purchase) {
      throw new ApiError(404, "PURCHASE_NOT_FOUND", "Purchase not found");
    }
    if (purchase.amount_paise !== amountPaise) {
      throw new ApiError(
        400, "PURCHASE_AMOUNT_MISMATCH",
        "Paid amount does not match the order amount");
    }
    const user = this.ensure(purchase.userId);
    if (purchase.status === "paid") {
      if (purchase.provider_payment_id !== paymentId) {
        throw new ApiError(
          409, "PURCHASE_ALREADY_PAID",
          "This order was already paid with a different payment");
      }
      return {
        purchase, coins: user.coins, connects: user.connects,
        already_credited: true
      };
    }
    if (purchase.status !== "pending") {
      throw new ApiError(
        409, "PURCHASE_NOT_PENDING", "This order cannot be paid");
    }
    purchase.status = "paid";
    purchase.provider_payment_id = paymentId;
    purchase.paid_at = new Date().toISOString();
    user.coins += purchase.coins;
    this.log(user, "coin_purchase", purchase.coins, 0);
    return {
      purchase, coins: user.coins, connects: user.connects,
      already_credited: false
    };
  }

  async listClients(
    workerId: string,
    query: ListClientsQuery
  ): Promise<DiscoverClient[]> {
    const limit = Math.min(Math.max(query.limit, 1), 50);
    const clients: DiscoverClient[] = [];
    for (const user of this.users.values()) {
      if (user.id === workerId || !["employer", "both"].includes(user.role)) {
        continue;
      }
      if (
        this.blocks.has(`${workerId}:${user.id}`) ||
        this.blocks.has(`${user.id}:${workerId}`)
      ) continue;
      const openJobs = this.jobs
        .filter((j) => j.employerId === user.id && j.status === "open")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      if (openJobs.length === 0) continue;
      if (
        query.category &&
        !openJobs.some(
          (j) => normalizeCategory(j.category) ===
            normalizeCategory(query.category!))
      ) continue;
      if (
        query.area &&
        !(user.area ?? "").toLowerCase().includes(query.area.toLowerCase())
      ) continue;
      if (
        query.q &&
        !`${user.displayName ?? ""} ${user.area ?? ""}`
          .toLowerCase().includes(query.q.toLowerCase())
      ) continue;
      const latest = openJobs[0];
      const mine = this.requests.find(
        (r) => r.worker_id === workerId && r.client_id === user.id);
      clients.push({
        id: user.id,
        display_name: user.displayName,
        employer_type: null,
        business_category: null,
        area: user.area,
        rating_avg: null,
        rating_count: 0,
        open_jobs_count: openJobs.length,
        categories: [...new Set(openJobs.map((j) => normalizeCategory(j.category)))],
        latest_open_job: {
          id: latest.id,
          title: latest.title,
          category: normalizeCategory(latest.category),
          area: latest.area,
          pay_amount_paise: latest.payAmountPaise,
          pay_period: latest.payPeriod,
          created_at: latest.createdAt
        },
        connect_status: mine?.status ?? null,
        can_connect: !mine || mine.status === "declined"
      });
    }
    return clients
      .sort((a, b) => b.open_jobs_count - a.open_jobs_count)
      .slice(Math.max(query.offset, 0), Math.max(query.offset, 0) + limit);
  }
}
