import { readFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { signAccessToken } from "../src/modules/auth/tokens";
import {
  decryptDeviceToken, encryptDeviceToken, hashDeviceToken,
  parseEncryptionKey, PgDeviceTokensRepository
} from "../src/modules/push/device-tokens.repository";
import {
  buildPushPayload, NoopPushTransport
} from "../src/modules/push/push.sender";

const USER = "00000000-0000-4000-8000-000000001101";
const OTHER = "00000000-0000-4000-8000-000000001102";
const SECRET = "device-tokens-test-secret-at-least-32-chars";
const KEY_B64 = randomBytes(32).toString("base64");
const TOKEN = "fcm-token-abcdefghijklmnopqrstuvwxyz-0123456789";

interface Row {
  user_id: string; token_hash: string; token_ciphertext: string;
  platform: string;
}

function fakePool() {
  const rows: Row[] = [];
  const run = async (text: string, params: unknown[] = []) => {
    if (text.includes("FROM users WHERE id")) {
      return { rows: params[0] === OTHER ? [] : [{ id: params[0] }] };
    }
    if (text.includes("INSERT INTO device_tokens")) {
      const [userId, hash, ciphertext, platform] =
        params as [string, string, string, string];
      const existing = rows.find((r) => r.token_hash === hash);
      if (existing) {
        existing.user_id = userId;
        existing.token_ciphertext = ciphertext;
        existing.platform = platform;
      } else {
        rows.push({
          user_id: userId, token_hash: hash,
          token_ciphertext: ciphertext, platform
        });
      }
      return { rows: [] };
    }
    if (text.includes("DELETE FROM device_tokens") &&
        text.includes("token_hash = $2")) {
      const before = rows.length;
      const kept = rows.filter(
        (r) => !(r.user_id === params[0] && r.token_hash === params[1]));
      rows.length = 0;
      rows.push(...kept);
      return { rows: [], rowCount: before - kept.length };
    }
    if (text.includes("DELETE FROM device_tokens")) {
      return { rows: [], rowCount: 0 };
    }
    if (text.includes("SELECT token_ciphertext")) {
      return {
        rows: rows.filter((r) => r.user_id === params[0])
          .map((r) => ({
            token_ciphertext: r.token_ciphertext, platform: r.platform
          }))
      };
    }
    return { rows: [] };
  };
  const pool = {
    query: run,
    connect: async () => ({ query: run, release: () => undefined })
  } as unknown as DbPool;
  return { pool, rows };
}

describe("device token crypto", () => {
  it("hashes deterministically and encrypts reversibly", () => {
    const key = parseEncryptionKey(KEY_B64)!;
    expect(hashDeviceToken(key, TOKEN)).toHaveLength(64);
    expect(hashDeviceToken(key, TOKEN)).toBe(hashDeviceToken(key, TOKEN));
    const stored = encryptDeviceToken(key, TOKEN);
    expect(stored).not.toContain(TOKEN);
    expect(decryptDeviceToken(key, stored)).toBe(TOKEN);
    expect(decryptDeviceToken(randomBytes(32), stored)).toBeNull();
    expect(decryptDeviceToken(key, "garbage")).toBeNull();
    expect(parseEncryptionKey(undefined)).toBeNull();
    expect(parseEncryptionKey("too-short")).toBeNull();
  });
});

describe("device token repository", () => {
  it("registers without storing the raw token and unregisters", async () => {
    const { pool, rows } = fakePool();
    const repo = new PgDeviceTokensRepository(pool, KEY_B64);
    await repo.register(USER, TOKEN, "android");
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(TOKEN);
    expect(await repo.tokensForUser(USER))
      .toEqual([{ token: TOKEN, platform: "android" }]);

    // Same device signing into another account reassigns the row.
    await repo.register(USER, TOKEN, "android");
    expect(rows).toHaveLength(1);

    expect(await repo.unregister(USER, TOKEN)).toEqual({ deleted: true });
    expect(await repo.unregister(USER, TOKEN)).toEqual({ deleted: false });
    expect(await repo.tokensForUser(USER)).toEqual([]);
  });

  it("fails closed without a valid encryption key", async () => {
    const { pool } = fakePool();
    for (const key of [undefined, "too-short"]) {
      const repo = new PgDeviceTokensRepository(pool, key);
      await expect(repo.register(USER, TOKEN, "android"))
        .rejects.toMatchObject({ status: 503, code: "PUSH_NOT_CONFIGURED" });
      await expect(repo.unregister(USER, TOKEN))
        .rejects.toMatchObject({ status: 503 });
      expect(await repo.tokensForUser(USER)).toEqual([]);
    }
  });

  it("rejects a deleted account", async () => {
    const { pool } = fakePool();
    const repo = new PgDeviceTokensRepository(pool, KEY_B64);
    await expect(repo.register(OTHER, TOKEN, "android"))
      .rejects.toMatchObject({ status: 401 });
  });
});

describe("push sender stub and payload", () => {
  it("noop transport sends nothing and reports not_configured", async () => {
    const payload = buildPushPayload({ type: "offer_received", jobId: "j1" });
    expect(await new NoopPushTransport()
      .send([{ token: TOKEN, platform: "android" }], payload))
      .toEqual({ sent: 0, reason: "not_configured" });
  });

  it("payload carries routing ids only, no personal data", () => {
    const payload = buildPushPayload({
      type: "message_received", jobId: "j1", applicationId: "a1"
    });
    expect(payload.data).toEqual({
      type: "message_received", job_id: "j1", application_id: "a1"
    });
    expect(JSON.stringify(payload)).not.toMatch(/phone|\+91|\d{10}/);
  });
});

describe("device token routes", () => {
  it("requires auth, validates strictly and registers", async () => {
    const { pool } = fakePool();
    const app = createApp(
      { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
      undefined,
      { deviceTokensRepository: new PgDeviceTokensRepository(pool, KEY_B64) }
    );
    const auth = signAccessToken(
      { id: USER, role: "worker", displayName: null, area: null }, SECRET);

    await request(app).post("/api/v1/me/device-tokens")
      .send({ token: TOKEN, platform: "android" }).expect(401);
    await request(app).post("/api/v1/me/device-tokens")
      .set("Authorization", `Bearer ${auth}`)
      .send({ token: TOKEN, platform: "android", user_id: OTHER })
      .expect(400);
    await request(app).post("/api/v1/me/device-tokens")
      .set("Authorization", `Bearer ${auth}`)
      .send({ token: "short", platform: "android" }).expect(400);
    const res = await request(app).post("/api/v1/me/device-tokens")
      .set("Authorization", `Bearer ${auth}`)
      .send({ token: TOKEN, platform: "android" }).expect(201);
    expect(res.body.data).toEqual({ registered: true, platform: "android" });
    expect(JSON.stringify(res.body)).not.toContain(TOKEN);

    const un = await request(app).post("/api/v1/me/device-tokens/unregister")
      .set("Authorization", `Bearer ${auth}`)
      .send({ token: TOKEN }).expect(200);
    expect(un.body.data).toEqual({ deleted: true });
  });
});

describe("migration 0018", () => {
  it("stores hash + ciphertext only, cascades on account deletion", () => {
    const sql = readFileSync(
      path.join(__dirname, "../migrations/0018_device_tokens.sql"), "utf8");
    expect(sql).toContain("token_hash");
    expect(sql).toContain("token_ciphertext");
    expect(sql).toContain("ON DELETE CASCADE");
    expect(sql).not.toMatch(/^\s+token\s+TEXT/m);
  });
});
