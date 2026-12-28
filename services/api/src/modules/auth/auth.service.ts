import { randomUUID } from "node:crypto";
import { ApiError } from "../../errors";
import type { AuthRepository, AuthUser } from "./auth.repository";
import { normalizeIndianMobile } from "./phone";
import type { OtpSender } from "./sender";
import {
  ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS, hashRefreshToken,
  hashWithSecret, MFA_TOKEN_TTL_SECONDS, newOtpCode,
  newRefreshToken, signAccessToken, signMfaToken
} from "./tokens";

export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
export const OTP_MAX_PER_PHONE_HOUR = 5;
export const OTP_MAX_PER_PHONE_DAY = 10;
export const OTP_MAX_PER_IP_HOUR = 20;

export interface MfaRequired {
  mfaRequired: true;
  mfaToken: string;
  expiresInSeconds: number;
  user: AuthUser;
}

export type LoginResult = SessionTokens | MfaRequired;

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: AuthUser;
}

export interface AuthServiceOptions {
  repository: AuthRepository;
  sender: OtpSender | null;
  jwtSecret: string;
  now?: () => Date;
}

const GENERIC_OTP_MESSAGE = "If this number can receive WhatsApp messages, a code has been sent";

export class AuthService {
  private now: () => Date;
  private totpEnabled: ((userId: string) => Promise<boolean>) | null = null;

  /** Wire the TOTP gate after construction (avoids a service cycle). */
  setTotpGate(fn: (userId: string) => Promise<boolean>): void {
    this.totpEnabled = fn;
  }

  constructor(private options: AuthServiceOptions) {
    this.now = options.now ?? (() => new Date());
  }

  private phoneHash(phoneE164: string): string {
    return hashWithSecret(this.options.jwtSecret, `phone:${phoneE164}`);
  }

  private codeHash(phoneE164: string, code: string): string {
    return hashWithSecret(this.options.jwtSecret, `otp:${phoneE164}:${code}`);
  }

  private ipHash(ip: string | undefined): string | null {
    return ip ? hashWithSecret(this.options.jwtSecret, `ip:${ip}`) : null;
  }

  async requestOtp(rawPhone: string, ip?: string): Promise<{ message: string; expiresInSeconds: number; resendAfterSeconds: number }> {
    const phone = normalizeIndianMobile(rawPhone);
    if (!phone) throw new ApiError(400, "VALIDATION_ERROR", "Enter a valid Indian mobile number");
    if (!this.options.sender) {
      // Production without WhatsApp config fails closed; no console fallback.
      throw new ApiError(503, "OTP_UNAVAILABLE", "Sign-in is temporarily unavailable");
    }
    const repo = this.options.repository;
    const now = this.now();
    const phoneHash = this.phoneHash(phone);
    const ipHash = this.ipHash(ip);

    // Reserve first: cooldown + caps are checked and counted atomically,
    // so parallel requests cannot exceed them while sends are in flight.
    const code = newOtpCode();
    const reservation = await repo.reserveOtpChallenge({
      phoneHash,
      codeHash: this.codeHash(phone, code),
      ipHash,
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt: new Date(now.getTime() + OTP_TTL_SECONDS * 1000)
    }, {
      now,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      maxPerPhoneHour: OTP_MAX_PER_PHONE_HOUR,
      maxPerPhoneDay: OTP_MAX_PER_PHONE_DAY,
      maxPerIpHour: OTP_MAX_PER_IP_HOUR
    });
    if (reservation.status === "cooldown") {
      throw new ApiError(429, "RATE_LIMITED", "Please wait before requesting another code");
    }
    if (reservation.status === "capped") {
      throw new ApiError(429, "RATE_LIMITED", "Too many code requests; try again later");
    }
    try {
      await this.options.sender.send(phone, code);
    } catch {
      // A failed send must not consume quota or start the cooldown.
      await repo.deleteOtpChallenge(reservation.challenge.id).catch(() => undefined);
      throw new ApiError(503, "OTP_UNAVAILABLE", "Could not send the code; try again later");
    }
    // Generic response: never reveals whether the number is registered.
    return {
      message: GENERIC_OTP_MESSAGE,
      expiresInSeconds: OTP_TTL_SECONDS,
      resendAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS
    };
  }

  async verifyOtp(rawPhone: string, code: string): Promise<LoginResult> {
    const phone = normalizeIndianMobile(rawPhone);
    if (!phone || !/^\d{6}$/.test(code)) {
      throw new ApiError(400, "VALIDATION_ERROR", "Enter the 6-digit code sent to your phone");
    }
    const repo = this.options.repository;
    const challenge = await repo.latestOtpChallenge(this.phoneHash(phone));
    const invalid = new ApiError(401, "OTP_INVALID", "That code is not valid; request a new one");
    if (!challenge) throw invalid;
    // Atomic: wrong code counts one attempt, right code consumes the
    // challenge; exactly one parallel caller can succeed with a code.
    const outcome = await repo.attemptOtpVerify({
      id: challenge.id,
      codeHash: this.codeHash(phone, code),
      now: this.now()
    });
    if (outcome !== "consumed") throw invalid;
    const user = await repo.upsertUserByPhone(phone);
    return this.issueSessionForUser(user);
  }

  async refresh(refreshToken: string): Promise<SessionTokens> {
    const repo = this.options.repository;
    const invalid = new ApiError(401, "SESSION_INVALID", "Session expired; sign in again");
    const replacement = newRefreshToken();
    // Atomic rotation: one parallel caller wins; a replayed token is
    // treated as theft and revokes the whole family inside the repo.
    const result = await repo.rotateRefreshToken({
      tokenHash: hashRefreshToken(refreshToken),
      replacement: {
        tokenHash: hashRefreshToken(replacement),
        expiresAt: new Date(
          this.now().getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000)
      },
      now: this.now()
    });
    if (result.status !== "rotated") throw invalid;
    return {
      accessToken: signAccessToken(result.user, this.options.jwtSecret),
      refreshToken: replacement,
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      user: result.user
    };
  }

  async logout(refreshToken: string): Promise<void> {
    const record = await this.options.repository.findRefreshToken(hashRefreshToken(refreshToken));
    if (record) await this.options.repository.revokeRefreshToken(record.id);
  }

  /**
   * Issue a fresh session after a first factor (OTP or passkey). When the
   * user has TOTP enabled, return a short-lived scoped MFA token instead;
   * the full session is issued only after POST /auth/totp/verify.
   */
  async issueSessionForUser(user: AuthUser): Promise<LoginResult> {
    if (this.totpEnabled && await this.totpEnabled(user.id)) {
      return {
        mfaRequired: true,
        mfaToken: signMfaToken(user, this.options.jwtSecret),
        expiresInSeconds: MFA_TOKEN_TTL_SECONDS,
        user
      };
    }
    return this.issueSession(user, randomUUID());
  }

  /** Full session after the second factor has been verified. */
  async issueFullSession(user: AuthUser): Promise<SessionTokens> {
    return this.issueSession(user, randomUUID());
  }

  private async issueSession(user: AuthUser, familyId: string): Promise<SessionTokens> {
    const refreshToken = newRefreshToken();
    await this.options.repository.createRefreshToken({
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      familyId,
      expiresAt: new Date(this.now().getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000)
    });
    return {
      accessToken: signAccessToken(user, this.options.jwtSecret),
      refreshToken,
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      user
    };
  }
}
