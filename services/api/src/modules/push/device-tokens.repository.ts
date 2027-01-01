import {
  createCipheriv, createDecipheriv, createHmac, randomBytes
} from "node:crypto";
import type { DbPool } from "../../db";
import { ApiError } from "../../errors";

/**
 * Push device tokens. The raw token is a bearer-like secret for one
 * device, so it is never stored or logged in plain text: rows hold a
 * keyed HMAC hash (dedupe/lookup) and AES-256-GCM ciphertext
 * (decrypted only in memory when sending). Without a valid
 * DEVICE_TOKEN_ENCRYPTION_KEY (32-byte base64) registration fails
 * closed; there is no plain-text fallback.
 */

export const MAX_DEVICE_TOKENS = 10;
export type DevicePlatform = "android" | "ios" | "web";

export interface DeviceTokenTarget {
  token: string;
  platform: DevicePlatform;
}

export interface DeviceTokensRepository {
  register(
    userId: string, token: string, platform: DevicePlatform
  ): Promise<{ registered: true; platform: DevicePlatform }>;
  unregister(userId: string, token: string): Promise<{ deleted: boolean }>;
  /**
   * Decrypted tokens with platform for the sender; never exposed
   * over HTTP. Platform matters: web tokens are Web Push
   * subscription JSON, android/ios are FCM registration tokens.
   */
  tokensForUser(userId: string): Promise<DeviceTokenTarget[]>;
}

const notConfigured = () => new ApiError(
  503, "PUSH_NOT_CONFIGURED", "Push notifications are not set up yet");
const accountGone = () =>
  new ApiError(401, "UNAUTHORISED", "Sign in to continue");

export function parseEncryptionKey(raw: string | undefined): Buffer | null {
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
}

export function hashDeviceToken(key: Buffer, token: string): string {
  return createHmac("sha256", key).update(token).digest("hex");
}

export function encryptDeviceToken(key: Buffer, token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"),
    data.toString("base64")].join(".");
}

export function decryptDeviceToken(key: Buffer, stored: string): string | null {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm", key, Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64")), decipher.final()
    ]).toString("utf8");
  } catch {
    return null;
  }
}

export class PgDeviceTokensRepository implements DeviceTokensRepository {
  private key: Buffer | null;

  constructor(private pool: DbPool, encryptionKey?: string) {
    this.key = parseEncryptionKey(encryptionKey);
  }

  private requireKey(): Buffer {
    if (!this.key) throw notConfigured();
    return this.key;
  }

  async register(
    userId: string, token: string, platform: DevicePlatform
  ): Promise<{ registered: true; platform: DevicePlatform }> {
    const key = this.requireKey();
    const user = await this.pool.query(
      "SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL", [userId]);
    if (!user.rows[0]) throw accountGone();
    await this.pool.query(
      `INSERT INTO device_tokens
         (user_id, token_hash, token_ciphertext, platform)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (token_hash) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         token_ciphertext = EXCLUDED.token_ciphertext,
         platform = EXCLUDED.platform,
         last_seen_at = now()`,
      [userId, hashDeviceToken(key, token),
        encryptDeviceToken(key, token), platform]
    );
    // Cap devices per account: drop the least recently seen extras.
    await this.pool.query(
      `DELETE FROM device_tokens
       WHERE user_id = $1 AND id NOT IN (
         SELECT id FROM device_tokens WHERE user_id = $1
         ORDER BY last_seen_at DESC, created_at DESC, id DESC
         LIMIT ${MAX_DEVICE_TOKENS}
       )`,
      [userId]
    );
    return { registered: true, platform };
  }

  async unregister(
    userId: string, token: string
  ): Promise<{ deleted: boolean }> {
    const key = this.requireKey();
    const result = await this.pool.query(
      "DELETE FROM device_tokens WHERE user_id = $1 AND token_hash = $2",
      [userId, hashDeviceToken(key, token)]
    );
    return { deleted: (result.rowCount ?? 0) > 0 };
  }

  async tokensForUser(userId: string): Promise<DeviceTokenTarget[]> {
    if (!this.key) return [];
    const result = await this.pool.query(
      `SELECT token_ciphertext, platform FROM device_tokens
       WHERE user_id = $1
       ORDER BY last_seen_at DESC
       LIMIT ${MAX_DEVICE_TOKENS}`,
      [userId]
    );
    const targets: DeviceTokenTarget[] = [];
    for (const row of result.rows as Array<Record<string, unknown>>) {
      const token = decryptDeviceToken(
        this.key, String(row.token_ciphertext));
      const platform = String(row.platform);
      if (token !== null &&
          (platform === "android" || platform === "ios" ||
           platform === "web")) {
        targets.push({ token, platform });
      }
    }
    return targets;
  }
}
