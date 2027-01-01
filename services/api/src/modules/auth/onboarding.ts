import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";
import { requireAuth } from "./auth.middleware";
import { hashWithSecret, newOtpCode } from "./tokens";

export interface OnboardingState {
  first_name: string | null;
  last_name: string | null;
  date_of_birth: string | null;
  qualification: string | null;
  current_role: string | null;
  email: string | null;
  email_verified: boolean;
  profile_complete: boolean;
  onboarding_complete: boolean;
  tour_complete: boolean;
  next_step: "profile" | "email" | "tour" | "done";
}

export interface EmailOtpSender {
  send(email: string, code: string): Promise<void>;
}

interface Row {
  first_name: string | null; last_name: string | null;
  date_of_birth: string | Date | null; qualification: string | null;
  current_role: string | null; email: string | null;
  email_verified_at: Date | null; onboarding_completed_at: Date | null;
  tour_completed_at: Date | null;
}

function toState(row: Row): OnboardingState {
  const dob = row.date_of_birth
    ? new Date(row.date_of_birth).toISOString().slice(0, 10) : null;
  const profile = Boolean(row.first_name && row.last_name && dob &&
    (row.qualification || row.current_role));
  const emailVerified = Boolean(row.email && row.email_verified_at);
  const tour = Boolean(row.tour_completed_at);
  return {
    first_name: row.first_name, last_name: row.last_name,
    date_of_birth: dob, qualification: row.qualification,
    current_role: row.current_role, email: row.email,
    email_verified: emailVerified, profile_complete: profile,
    onboarding_complete: Boolean(row.onboarding_completed_at),
    tour_complete: tour,
    next_step: !profile ? "profile" : !emailVerified ? "email"
      : !tour ? "tour" : "done"
  };
}

export interface OnboardingRepository {
  get(userId: string): Promise<OnboardingState | null>;
  saveProfile(userId: string, input: {
    firstName: string; lastName: string; dateOfBirth: string;
    qualification: string | null; currentRole: string | null;
  }): Promise<OnboardingState>;
  reserveEmailOtp(userId: string, emailHash: string, codeHash: string,
    expiresAt: Date, now: Date): Promise<"reserved" | "cooldown" | "capped">;
  deleteEmailOtp(userId: string, emailHash: string): Promise<void>;
  verifyEmailOtp(userId: string, email: string, emailHash: string,
    codeHash: string, now: Date): Promise<"verified" | "invalid" | "email_taken">;
  completeTour(userId: string): Promise<OnboardingState>;
}

const COLS = `first_name, last_name, date_of_birth, qualification,
  "current_role", email, email_verified_at, onboarding_completed_at,
  tour_completed_at`;

export class PgOnboardingRepository implements OnboardingRepository {
  constructor(private pool: DbPool) {}

  async get(userId: string): Promise<OnboardingState | null> {
    const res = await this.pool.query(
      `SELECT ${COLS} FROM users WHERE id = $1 AND deleted_at IS NULL`, [userId]);
    return res.rows[0] ? toState(res.rows[0] as Row) : null;
  }

  async saveProfile(userId: string, input: {
    firstName: string; lastName: string; dateOfBirth: string;
    qualification: string | null; currentRole: string | null;
  }): Promise<OnboardingState> {
    const res = await this.pool.query(
      `UPDATE users SET first_name = $2, last_name = $3,
         date_of_birth = $4, qualification = $5, "current_role" = $6,
         display_name = $2 || ' ' || $3, updated_at = now()
       WHERE id = $1 AND deleted_at IS NULL RETURNING ${COLS}`,
      [userId, input.firstName, input.lastName, input.dateOfBirth,
       input.qualification, input.currentRole]);
    if (!res.rows[0]) throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
    return toState(res.rows[0] as Row);
  }

  async reserveEmailOtp(userId: string, emailHash: string, codeHash: string,
    expiresAt: Date, now: Date): Promise<"reserved" | "cooldown" | "capped"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`email-otp:${userId}`]);
      const res = await client.query(
        `SELECT consumed_at, created_at FROM email_otp_challenges
         WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, [userId]);
      const latest = res.rows[0] as
        { consumed_at: Date | null; created_at: Date } | undefined;
      if (latest && !latest.consumed_at &&
          now.getTime() - new Date(latest.created_at).getTime() < 30_000) {
        await client.query("ROLLBACK");
        return "cooldown";
      }
      const counts = await client.query(
        `SELECT count(*)::int AS n FROM email_otp_challenges
         WHERE user_id = $1 AND created_at >= $2`,
        [userId, new Date(now.getTime() - 60 * 60 * 1000)]);
      if ((counts.rows[0] as { n: number }).n >= 5) {
        await client.query("ROLLBACK");
        return "capped";
      }
      await client.query(
        `INSERT INTO email_otp_challenges
           (user_id, email_hash, code_hash, max_attempts, expires_at, created_at)
         VALUES ($1, $2, $3, 5, $4, $5)`,
        [userId, emailHash, codeHash, expiresAt, now]);
      await client.query("COMMIT");
      return "reserved";
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally { client.release(); }
  }

  async deleteEmailOtp(userId: string, emailHash: string): Promise<void> {
    await this.pool.query(
      `DELETE FROM email_otp_challenges WHERE id = (
         SELECT id FROM email_otp_challenges
         WHERE user_id = $1 AND email_hash = $2 AND consumed_at IS NULL
         ORDER BY created_at DESC, id DESC LIMIT 1)`, [userId, emailHash]);
  }

  async verifyEmailOtp(userId: string, email: string, emailHash: string,
    codeHash: string, now: Date): Promise<"verified" | "invalid" | "email_taken"> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `SELECT * FROM email_otp_challenges WHERE user_id = $1
         ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`, [userId]);
      const row = res.rows[0] as {
        id: string; email_hash: string; code_hash: string; attempts: number;
        max_attempts: number; expires_at: Date; consumed_at: Date | null;
      } | undefined;
      if (!row || row.consumed_at || row.email_hash !== emailHash ||
          new Date(row.expires_at) <= now || row.attempts >= row.max_attempts) {
        await client.query("ROLLBACK");
        return "invalid";
      }
      const a = Buffer.from(row.code_hash);
      const b = Buffer.from(codeHash);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        await client.query(
          "UPDATE email_otp_challenges SET attempts = attempts + 1 WHERE id = $1",
          [row.id]);
        await client.query("COMMIT");
        return "invalid";
      }
      const taken = await client.query(
        `SELECT id FROM users WHERE lower(email) = lower($1)
           AND id <> $2 AND deleted_at IS NULL LIMIT 1`, [email, userId]);
      if (taken.rows[0]) {
        await client.query("ROLLBACK");
        return "email_taken";
      }
      await client.query(
        "UPDATE email_otp_challenges SET consumed_at = $2 WHERE id = $1",
        [row.id, now]);
      await client.query(
        `UPDATE users SET email = $2, email_verified_at = $3,
           onboarding_completed_at = COALESCE(onboarding_completed_at, $3),
           updated_at = now()
         WHERE id = $1 AND deleted_at IS NULL`, [userId, email, now]);
      await client.query("COMMIT");
      return "verified";
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally { client.release(); }
  }

  async completeTour(userId: string): Promise<OnboardingState> {
    const res = await this.pool.query(
      `UPDATE users SET tour_completed_at = COALESCE(tour_completed_at, now()),
         updated_at = now()
       WHERE id = $1 AND deleted_at IS NULL RETURNING ${COLS}`, [userId]);
    if (!res.rows[0]) throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
    return toState(res.rows[0] as Row);
  }
}

interface MemoryChallenge {
  userId: string; emailHash: string; codeHash: string; attempts: number;
  expiresAt: Date; consumedAt: Date | null; createdAt: Date;
}

export class MemoryOnboardingRepository implements OnboardingRepository {
  rows = new Map<string, Row>();
  challenges: MemoryChallenge[] = [];

  private row(userId: string): Row {
    let row = this.rows.get(userId);
    if (!row) {
      row = {
        first_name: null, last_name: null, date_of_birth: null,
        qualification: null, current_role: null, email: null,
        email_verified_at: null, onboarding_completed_at: null,
        tour_completed_at: null
      };
      this.rows.set(userId, row);
    }
    return row;
  }

  async get(userId: string): Promise<OnboardingState> {
    return toState(this.row(userId));
  }

  async saveProfile(userId: string, input: {
    firstName: string; lastName: string; dateOfBirth: string;
    qualification: string | null; currentRole: string | null;
  }): Promise<OnboardingState> {
    const row = this.row(userId);
    row.first_name = input.firstName;
    row.last_name = input.lastName;
    row.date_of_birth = input.dateOfBirth;
    row.qualification = input.qualification;
    row.current_role = input.currentRole;
    return toState(row);
  }

  async reserveEmailOtp(userId: string, emailHash: string, codeHash: string,
    expiresAt: Date, now: Date): Promise<"reserved" | "cooldown" | "capped"> {
    const mine = this.challenges.filter((c) => c.userId === userId);
    const latest = mine[mine.length - 1];
    if (latest && !latest.consumedAt &&
        now.getTime() - latest.createdAt.getTime() < 30_000) return "cooldown";
    if (mine.filter((c) =>
      c.createdAt.getTime() >= now.getTime() - 60 * 60 * 1000).length >= 5) {
      return "capped";
    }
    this.challenges.push({
      userId, emailHash, codeHash, attempts: 0,
      expiresAt, consumedAt: null, createdAt: now
    });
    return "reserved";
  }

  async deleteEmailOtp(userId: string, emailHash: string): Promise<void> {
    const mine = this.challenges.filter(
      (c) => c.userId === userId && c.emailHash === emailHash && !c.consumedAt);
    const latest = mine[mine.length - 1];
    if (latest) this.challenges = this.challenges.filter((c) => c !== latest);
  }

  async verifyEmailOtp(userId: string, email: string, emailHash: string,
    codeHash: string, now: Date): Promise<"verified" | "invalid" | "email_taken"> {
    const mine = this.challenges.filter((c) => c.userId === userId);
    const row = mine[mine.length - 1];
    if (!row || row.consumedAt || row.emailHash !== emailHash ||
        row.expiresAt <= now || row.attempts >= 5) return "invalid";
    if (row.codeHash !== codeHash) { row.attempts += 1; return "invalid"; }
    for (const [id, other] of this.rows) {
      if (id !== userId && other.email?.toLowerCase() === email.toLowerCase()) {
        return "email_taken";
      }
    }
    row.consumedAt = now;
    const user = this.row(userId);
    user.email = email;
    user.email_verified_at = now;
    user.onboarding_completed_at = user.onboarding_completed_at ?? now;
    return "verified";
  }

  async completeTour(userId: string): Promise<OnboardingState> {
    const row = this.row(userId);
    row.tour_completed_at = row.tour_completed_at ?? new Date();
    return toState(row);
  }
}

const profileSchema = z.object({
  first_name: z.string().trim().min(1).max(60),
  last_name: z.string().trim().min(1).max(60),
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  qualification: z.string().trim().max(120).optional(),
  current_role: z.string().trim().max(120).optional()
}).refine((v) => Boolean(v.qualification || v.current_role), {
  message: "Add your qualification or current role"
});
const emailSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254)
    .refine((v) => v.endsWith("@gmail.com"), "Enter a Gmail address")
});
const emailVerifySchema = emailSchema.extend({
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code")
});

function validDob(value: string): boolean {
  const dob = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(dob.getTime()) ||
      dob.toISOString().slice(0, 10) !== value) return false;
  const now = new Date();
  const age = now.getUTCFullYear() - dob.getUTCFullYear() -
    (now < new Date(Date.UTC(now.getUTCFullYear(),
      dob.getUTCMonth(), dob.getUTCDate())) ? 1 : 0);
  return age >= 18 && age <= 100;
}

export function onboardingRouter(
  repository: OnboardingRepository | undefined,
  sender: EmailOtpSender | null,
  jwtSecret: string
): Router {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const repo = () => {
    if (!repository) {
      throw new ApiError(503, "DATABASE_UNAVAILABLE",
        "Sign-up is temporarily unavailable");
    }
    return repository;
  };
  const emailHash = (email: string) =>
    hashWithSecret(jwtSecret, `email:${email}`);
  const codeHash = (email: string, code: string) =>
    hashWithSecret(jwtSecret, `email-otp:${email}:${code}`);

  router.get("/auth/onboarding", auth, async (req, res, next) => {
    try {
      const state = await repo().get(req.auth!.userId);
      if (!state) throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
      res.json({ data: state });
    } catch (err) { next(err); }
  });

  router.put("/auth/onboarding/profile", auth, async (req, res, next) => {
    try {
      const body = profileSchema.parse(req.body);
      if (!validDob(body.date_of_birth)) {
        throw new ApiError(400, "VALIDATION_ERROR",
          "Enter a valid date of birth (you must be 18 or older)");
      }
      const state = await repo().saveProfile(req.auth!.userId, {
        firstName: body.first_name, lastName: body.last_name,
        dateOfBirth: body.date_of_birth,
        qualification: body.qualification || null,
        currentRole: body.current_role || null
      });
      res.json({ data: state });
    } catch (err) { next(err); }
  });

  router.post("/auth/onboarding/email/request", auth, async (req, res, next) => {
    try {
      const { email } = emailSchema.parse(req.body);
      if (!sender) {
        throw new ApiError(503, "EMAIL_OTP_UNAVAILABLE",
          "Gmail verification is not set up yet. You can finish it later.");
      }
      const now = new Date();
      const code = newOtpCode();
      const reserved = await repo().reserveEmailOtp(
        req.auth!.userId, emailHash(email), codeHash(email, code),
        new Date(now.getTime() + 5 * 60 * 1000), now);
      if (reserved === "cooldown") {
        throw new ApiError(429, "RATE_LIMITED",
          "Please wait before requesting another code");
      }
      if (reserved === "capped") {
        throw new ApiError(429, "RATE_LIMITED",
          "Too many code requests; try again later");
      }
      try {
        await sender.send(email, code);
      } catch {
        await repo().deleteEmailOtp(req.auth!.userId, emailHash(email))
          .catch(() => undefined);
        throw new ApiError(503, "EMAIL_OTP_UNAVAILABLE",
          "Could not send the code; try again later");
      }
      res.status(202).json({
        status: "otp_sent", expires_in_seconds: 300, resend_after_seconds: 30
      });
    } catch (err) { next(err); }
  });

  router.post("/auth/onboarding/email/verify", auth, async (req, res, next) => {
    try {
      const body = emailVerifySchema.parse(req.body);
      const result = await repo().verifyEmailOtp(
        req.auth!.userId, body.email, emailHash(body.email),
        codeHash(body.email, body.code), new Date());
      if (result === "email_taken") {
        throw new ApiError(409, "EMAIL_TAKEN",
          "That Gmail is already used by another account");
      }
      if (result !== "verified") {
        throw new ApiError(400, "OTP_INVALID",
          "That code is wrong or expired. Request a new one.");
      }
      res.json({ data: await repo().get(req.auth!.userId) });
    } catch (err) { next(err); }
  });

  router.post("/auth/onboarding/tour/complete", auth, async (req, res, next) => {
    try {
      res.json({ data: await repo().completeTour(req.auth!.userId) });
    } catch (err) { next(err); }
  });

  return router;
}

