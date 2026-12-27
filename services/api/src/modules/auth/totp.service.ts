import {
  createCipheriv, createDecipheriv, createHash, randomBytes
} from "node:crypto";
import { Secret, TOTP } from "otpauth";
import { ApiError } from "../../errors";
import type { AuthUser } from "./auth.repository";
import type { SessionTokens } from "./auth.service";
import { hashWithSecret, verifyMfaToken } from "./tokens";
import type { TotpRepository, UserTotp } from "./totp.repository";

export const TOTP_MAX_MFA_ATTEMPTS = 5;
export const TOTP_RECOVERY_CODE_COUNT = 10;
const PERIOD_SECONDS = 30;

export interface TotpServiceOptions {
  repository: TotpRepository;
  /** Base64 32-byte AES key; required in production. */
  encryptionKey?: string;
  nodeEnv: "development" | "test" | "production";
  jwtSecret: string;
  getUserById: (id: string) => Promise<AuthUser | null>;
  issueFullSession: (user: AuthUser) => Promise<SessionTokens>;
  now?: () => Date;
}

const unavailable = () =>
  new ApiError(503, "TOTP_UNAVAILABLE", "Two-step verification is temporarily unavailable");
const invalid = () =>
  new ApiError(401, "TOTP_INVALID", "That code is not valid; try again");

export class TotpService {
  private now: () => Date;

  constructor(private options: TotpServiceOptions) {
    this.now = options.now ?? (() => new Date());
  }

  private key(): Buffer {
    const raw = this.options.encryptionKey;
    if (raw) {
      const key = Buffer.from(raw, "base64");
      if (key.length !== 32) throw unavailable();
      return key;
    }
    // Production fails closed; dev/test derive a local-only key.
    if (this.options.nodeEnv === "production") throw unavailable();
    return createHash("sha256").update(`totp-dev:${this.options.jwtSecret}`).digest();
  }

  private encrypt(secretBase32: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key(), iv);
    const ciphertext = Buffer.concat([
      cipher.update(secretBase32, "utf8"), cipher.final()
    ]);
    return [iv, cipher.getAuthTag(), ciphertext]
      .map((part) => part.toString("base64url")).join(".");
  }

  private decrypt(encrypted: string): string {
    const [iv, tag, ciphertext] = encrypted.split(".")
      .map((part) => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", this.key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext), decipher.final()
    ]).toString("utf8");
  }

  private totp(secretBase32: string, label: string): TOTP {
    return new TOTP({
      issuer: "Part-Timers", label, algorithm: "SHA1",
      digits: 6, period: PERIOD_SECONDS,
      secret: Secret.fromBase32(secretBase32)
    });
  }

  /** Validate a code; returns the matched time-step or null. */
  private validateCode(record: UserTotp, code: string): number | null {
    if (!/^\d{6}$/.test(code)) return null;
    let secret: string;
    try {
      secret = this.decrypt(record.secretEncrypted);
    } catch {
      throw unavailable();
    }
    const delta = this.totp(secret, "user").validate({
      token: code, window: 1, timestamp: this.now().getTime()
    });
    if (delta === null) return null;
    const step = Math.floor(this.now().getTime() / 1000 / PERIOD_SECONDS) + delta;
    // Replay protection: each time-step code works once.
    if (record.lastUsedStep !== null && step <= record.lastUsedStep) return null;
    return step;
  }

  private recoveryHash(code: string): string {
    return hashWithSecret(
      this.options.jwtSecret, `recovery:${code.replace(/[\s-]/g, "").toUpperCase()}`);
  }

  async isEnabled(userId: string): Promise<boolean> {
    const record = await this.options.repository.get(userId);
    return Boolean(record?.enabled);
  }

  async status(userId: string): Promise<{ enabled: boolean; recoveryCodesRemaining: number }> {
    const record = await this.options.repository.get(userId);
    return {
      enabled: Boolean(record?.enabled),
      recoveryCodesRemaining: record?.enabled
        ? await this.options.repository.countRecoveryCodes(userId) : 0
    };
  }

  async setup(user: AuthUser): Promise<{ otpauthUri: string; secret: string }> {
    const existing = await this.options.repository.get(user.id);
    if (existing?.enabled) {
      throw new ApiError(409, "TOTP_ALREADY_ENABLED",
        "Two-step verification is already on; turn it off before setting up again");
    }
    const secret = new Secret({ size: 20 });
    await this.options.repository.upsertPending(user.id, this.encrypt(secret.base32));
    // Shown once for QR/manual entry; never returned again after setup.
    const label = user.displayName ?? "Part-Timers user";
    return {
      otpauthUri: this.totp(secret.base32, label).toString(),
      secret: secret.base32
    };
  }

  async confirm(user: AuthUser, code: string): Promise<{ recoveryCodes: string[] }> {
    const record = await this.options.repository.get(user.id);
    if (!record || record.enabled) throw invalid();
    const step = this.validateCode(record, code);
    if (step === null) throw invalid();
    await this.options.repository.enable(user.id, step);
    const recoveryCodes = Array.from({ length: TOTP_RECOVERY_CODE_COUNT }, () => {
      const raw = randomBytes(6).toString("hex").toUpperCase();
      return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    });
    await this.options.repository.replaceRecoveryCodes(
      user.id, recoveryCodes.map((c) => this.recoveryHash(c)));
    // Shown once; only hashes are stored.
    return { recoveryCodes };
  }

  async verifyMfa(mfaToken: string, code: string): Promise<SessionTokens> {
    const claims = verifyMfaToken(mfaToken, this.options.jwtSecret);
    if (!claims) throw invalid();
    const tokenHash = hashWithSecret(this.options.jwtSecret, `mfa:${claims.jti}`);
    if (await this.options.repository.getMfaAttempts(tokenHash) >= TOTP_MAX_MFA_ATTEMPTS) {
      throw new ApiError(429, "RATE_LIMITED", "Too many attempts; sign in again");
    }
    const record = await this.options.repository.get(claims.sub);
    const user = await this.options.getUserById(claims.sub);
    if (!record?.enabled || !user) throw invalid();

    const step = this.validateCode(record, code);
    const recoveryOk = step === null &&
      await this.options.repository.consumeRecoveryCode(claims.sub, this.recoveryHash(code));
    if (step === null && !recoveryOk) {
      await this.options.repository.incrementMfaAttempts(
        tokenHash, new Date(this.now().getTime() + 5 * 60_000));
      throw invalid();
    }
    if (step !== null) {
      await this.options.repository.setLastUsedStep(claims.sub, step);
    }
    await this.options.repository.consumeMfaToken(
      tokenHash, new Date(this.now().getTime() + 5 * 60_000));
    return this.options.issueFullSession(user);
  }

  async disable(user: AuthUser, code: string): Promise<void> {
    const record = await this.options.repository.get(user.id);
    if (!record?.enabled) {
      throw new ApiError(404, "NOT_FOUND", "Two-step verification is not on");
    }
    const step = this.validateCode(record, code);
    const recoveryOk = step === null &&
      await this.options.repository.consumeRecoveryCode(user.id, this.recoveryHash(code));
    if (step === null && !recoveryOk) throw invalid();
    await this.options.repository.delete(user.id);
  }
}
