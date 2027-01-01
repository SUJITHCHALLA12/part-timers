import { generateKeyPairSync } from "node:crypto";
import { loadConfig } from "../src/config";
import type { DbPool } from "../src/db";
import { PgApplicationsRepository } from
  "../src/modules/applications/applications.repository";
import type { DeviceTokensRepository } from
  "../src/modules/push/device-tokens.repository";
import {
  buildPushPayload, createPushTransport, FcmPushTransport,
  NoopPushTransport, type PushTransport
} from "../src/modules/push/push.sender";
import { PushNotifier, type PushLogLine } from
  "../src/modules/push/push.service";

const USER = "00000000-0000-4000-8000-000000001201";
const TOKEN_A = "device-token-aaaaaaaaaaaaaaaaaaaaaaaa";
const TOKEN_B = "device-token-bbbbbbbbbbbbbbbbbbbbbbbb";
const payload = buildPushPayload({ type: "offer_received", jobId: "j1" });
const target = (token: string) =>
  ({ token, platform: "android" as const });

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const FCM = {
  projectId: "demo-project",
  clientEmail: "sender@demo-project.iam.gserviceaccount.com",
  privateKey: PEM
};

function jsonRes(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  } as Response;
}

/** Scripted fetch: auth always succeeds unless authStatus says else. */
function fakeFetch(
  sendResults: Array<Response | Error>, authStatus = 200
) {
  const calls: Array<{ url: string; body: string }> = [];
  let sendIndex = 0;
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: String(init?.body ?? "") });
    if (String(url).includes("oauth2.googleapis.com")) {
      return authStatus === 200
        ? jsonRes(200, { access_token: "ya29.test", expires_in: 3600 })
        : jsonRes(authStatus, { error: "invalid_grant" });
    }
    const next = sendResults[Math.min(sendIndex++, sendResults.length - 1)];
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { fetchFn, calls };
}

const noSleep = async () => undefined;

describe("push transport selection", () => {
  it("stays a no-op without complete credentials", async () => {
    for (const cfg of [undefined,
      { projectId: "p", clientEmail: "", privateKey: PEM },
      { projectId: "p", clientEmail: "e", privateKey: "" }]) {
      const transport = createPushTransport(cfg);
      expect(transport).toBeInstanceOf(NoopPushTransport);
      expect(transport.configured).toBe(false);
      expect(await transport.send([target(TOKEN_A)], payload))
        .toEqual({ sent: 0, reason: "not_configured" });
    }
    expect(createPushTransport(FCM).configured).toBe(true);
  });

  it("config keeps FCM off unless all three env vars are set", () => {
    expect(loadConfig({ FCM_PROJECT_ID: "p" }).fcm).toBeUndefined();
    const full = loadConfig({
      FCM_PROJECT_ID: "p",
      FCM_SERVICE_ACCOUNT_EMAIL: "e@example.com",
      FCM_PRIVATE_KEY: "line1\\nline2"
    });
    expect(full.fcm).toEqual({
      projectId: "p", clientEmail: "e@example.com",
      privateKey: "line1\nline2"
    });
  });
});

describe("FCM transport", () => {
  it("sends per token and caches the access token", async () => {
    const { fetchFn, calls } = fakeFetch([jsonRes(200, { name: "m/1" })]);
    const transport = new FcmPushTransport(
      FCM, { fetchFn, sleep: noSleep });
    expect(await transport.send([target(TOKEN_A), target(TOKEN_B)], payload))
      .toMatchObject({ sent: 2, failed: 0, reason: "sent" });
    expect(await transport.send([target(TOKEN_A)], payload))
      .toMatchObject({ sent: 1, reason: "sent" });
    const authCalls = calls.filter((c) => c.url.includes("oauth2"));
    expect(authCalls).toHaveLength(1);
    const send = calls.find((c) => c.url.includes("messages:send"))!;
    expect(send.url).toContain("/projects/demo-project/messages:send");
    const body = JSON.parse(send.body);
    expect(body.message.token).toBe(TOKEN_A);
    expect(body.message.data).toEqual(
      { type: "offer_received", job_id: "j1" });
    expect(send.body).not.toMatch(/phone|\+91/);
  });

  it("reports dead tokens for cleanup, without retrying them", async () => {
    const dead = jsonRes(404, { error: {
      status: "NOT_FOUND",
      details: [{ errorCode: "UNREGISTERED" }]
    } });
    const { fetchFn, calls } = fakeFetch([dead, jsonRes(200, {})]);
    const transport = new FcmPushTransport(
      FCM, { fetchFn, sleep: noSleep });
    const result = await transport.send([target(TOKEN_A), target(TOKEN_B)], payload);
    expect(result).toMatchObject({ sent: 1, reason: "partial" });
    expect(result.invalidTokens).toEqual([TOKEN_A]);
    expect(calls.filter((c) => c.url.includes("messages:send")))
      .toHaveLength(2);
  });

  it("retries transient failures with backoff, then succeeds", async () => {
    const { fetchFn } = fakeFetch([
      jsonRes(503, { error: { status: "UNAVAILABLE" } }),
      new Error("socket reset"),
      jsonRes(200, { name: "m/2" })
    ]);
    const sleeps: number[] = [];
    const transport = new FcmPushTransport(FCM, {
      fetchFn, sleep: async (ms) => { sleeps.push(ms); }
    });
    expect(await transport.send([target(TOKEN_A)], payload))
      .toMatchObject({ sent: 1, reason: "sent" });
    expect(sleeps).toEqual([250, 500]);
  });

  it("gives up after bounded retries and never fakes success", async () => {
    const { fetchFn, calls } = fakeFetch(
      [jsonRes(500, { error: { status: "INTERNAL" } })]);
    const transport = new FcmPushTransport(
      FCM, { fetchFn, sleep: noSleep });
    expect(await transport.send([target(TOKEN_A)], payload))
      .toMatchObject({ sent: 0, failed: 1, reason: "failed" });
    expect(calls.filter((c) => c.url.includes("messages:send")))
      .toHaveLength(3);
  });

  it("does not retry a non-transient rejection", async () => {
    const { fetchFn, calls } = fakeFetch([jsonRes(400, { error: {
      status: "INVALID_ARGUMENT", message: "bad payload field"
    } })]);
    const transport = new FcmPushTransport(
      FCM, { fetchFn, sleep: noSleep });
    const result = await transport.send([target(TOKEN_A)], payload);
    expect(result).toMatchObject({ sent: 0, failed: 1, reason: "failed" });
    expect(result.invalidTokens).toEqual([]);
    expect(calls.filter((c) => c.url.includes("messages:send")))
      .toHaveLength(1);
  });

  it("skips web subscriptions honestly instead of faking or deleting", async () => {
    const { fetchFn, calls } = fakeFetch([jsonRes(200, {})]);
    const transport = new FcmPushTransport(
      FCM, { fetchFn, sleep: noSleep });
    const web = { token: "{\"endpoint\":\"https://push.example/x\"}",
      platform: "web" as const };
    expect(await transport.send([web], payload)).toMatchObject(
      { sent: 0, failed: 0, skipped: 1, reason: "unsupported" });
    expect(calls).toHaveLength(0); // no auth, no send attempt
    const mixed = await transport.send([web, target(TOKEN_A)], payload);
    expect(mixed).toMatchObject(
      { sent: 1, skipped: 1, reason: "partial" });
    expect(mixed.invalidTokens).toEqual([]);
  });

  it("auth failure sends nothing and reports failed", async () => {
    const { fetchFn, calls } = fakeFetch([jsonRes(200, {})], 401);
    const transport = new FcmPushTransport(
      FCM, { fetchFn, sleep: noSleep });
    expect(await transport.send([target(TOKEN_A), target(TOKEN_B)], payload))
      .toMatchObject({ sent: 0, failed: 2, reason: "failed" });
    expect(calls.filter((c) => c.url.includes("messages:send")))
      .toHaveLength(0);
  });
});

function fakeTokens(tokens: string[]) {
  const unregistered: string[] = [];
  let lookups = 0;
  const repo: DeviceTokensRepository = {
    register: async (_u, _t, platform) => ({ registered: true, platform }),
    unregister: async (_u, token) => {
      unregistered.push(token);
      return { deleted: true };
    },
    tokensForUser: async () => {
      lookups++;
      return tokens.map((token) => ({ token, platform: "android" as const }));
    }
  };
  return { repo, unregistered, lookups: () => lookups };
}

describe("push notifier queue", () => {
  it("drops without touching tokens when not configured", async () => {
    const { repo, lookups } = fakeTokens([TOKEN_A]);
    const logs: PushLogLine[] = [];
    const notifier = new PushNotifier(
      repo, new NoopPushTransport(), (l) => logs.push(l));
    expect(notifier.enqueue({ userId: USER, type: "offer_received" }))
      .toBe(false);
    await notifier.drain();
    expect(lookups()).toBe(0);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ reason: "not_configured" });
    expect(JSON.stringify(logs)).not.toContain(USER);
    expect(JSON.stringify(logs)).not.toContain(TOKEN_A);
  });

  it("delivers, cleans dead tokens and logs counts only", async () => {
    const { repo, unregistered } = fakeTokens([TOKEN_A, TOKEN_B]);
    const transport: PushTransport = {
      configured: true,
      send: async () => ({
        sent: 1, failed: 0, reason: "partial",
        invalidTokens: [TOKEN_B]
      })
    };
    const logs: PushLogLine[] = [];
    const notifier = new PushNotifier(
      repo, transport, (l) => logs.push(l));
    expect(notifier.enqueue(
      { userId: USER, type: "message_received", jobId: "j1" })).toBe(true);
    await notifier.drain();
    expect(unregistered).toEqual([TOKEN_B]);
    expect(logs[0]).toMatchObject(
      { reason: "partial", sent: 1, invalid: 1 });
    expect(JSON.stringify(logs)).not.toContain(TOKEN_A);
    expect(JSON.stringify(logs)).not.toContain(USER);
  });

  it("no devices is a quiet no-op; transport errors never throw", async () => {
    const logs: PushLogLine[] = [];
    const empty = new PushNotifier(
      fakeTokens([]).repo,
      { configured: true, send: async () => ({ sent: 0, reason: "sent" }) },
      (l) => logs.push(l));
    empty.enqueue({ userId: USER, type: "offer_received" });
    await empty.drain();
    expect(logs[0]).toMatchObject({ reason: "no_devices" });

    const broken = new PushNotifier(
      fakeTokens([TOKEN_A]).repo,
      { configured: true,
        send: async () => { throw new Error("boom"); } },
      (l) => logs.push(l));
    broken.enqueue({ userId: USER, type: "offer_received" });
    await expect(broken.drain()).resolves.toBeUndefined();
    expect(logs[1]).toMatchObject({ reason: "error" });
  });

  it("drops beyond the bounded queue instead of growing forever", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const transport: PushTransport = {
      configured: true,
      send: async () => {
        await gate;
        return { sent: 1, reason: "sent" };
      }
    };
    const logs: PushLogLine[] = [];
    const notifier = new PushNotifier(
      fakeTokens([TOKEN_A]).repo, transport, (l) => logs.push(l), 1);
    expect(notifier.enqueue({ userId: USER, type: "offer_received" }))
      .toBe(true); // starts delivering immediately
    expect(notifier.enqueue({ userId: USER, type: "offer_received" }))
      .toBe(true); // queued (1)
    expect(notifier.enqueue({ userId: USER, type: "offer_received" }))
      .toBe(false); // queue full
    expect(logs.some((l) => l.reason === "queue_full")).toBe(true);
    release();
    await notifier.drain();
  });
});

describe("notification creation wiring", () => {
  function applyPool(order: string[], failInsert = false): DbPool {
    const client = {
      query: async (text: string) => {
        if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
          order.push(text);
          return { rows: [] };
        }
        if (text.includes("FROM jobs")) {
          return { rows: [{
            employer_id: "employer-1", status: "open", title: "Helper"
          }] };
        }
        if (text.includes("INSERT INTO applications")) {
          if (failInsert) throw new Error("insert failed");
          return { rows: [{
            id: "app-1", job_id: "job-1", status: "applied",
            created_at: new Date()
          }] };
        }
        if (text.includes("INSERT INTO notifications")) {
          order.push("NOTIFICATION");
          return { rows: [] };
        }
        return { rows: [] };
      },
      release: () => undefined
    };
    return {
      query: async () => ({ rows: [] }),
      connect: async () => client
    } as unknown as DbPool;
  }

  it("enqueues push only after the notification commits", async () => {
    const order: string[] = [];
    const events: unknown[] = [];
    const push = {
      enqueue: (event: unknown) => {
        order.push("ENQUEUE");
        events.push(event);
        return true;
      }
    } as unknown as PushNotifier;
    const repo = new PgApplicationsRepository(applyPool(order), push);
    await repo.apply("job-1", "worker-1");
    expect(order).toEqual(["BEGIN", "NOTIFICATION", "COMMIT", "ENQUEUE"]);
    expect(events).toEqual([{
      userId: "employer-1", type: "application_received",
      jobId: "job-1", applicationId: "app-1"
    }]);
  });

  it("never enqueues when the transaction rolls back", async () => {
    const order: string[] = [];
    let enqueued = 0;
    const push = {
      enqueue: () => { enqueued++; return true; }
    } as unknown as PushNotifier;
    const repo = new PgApplicationsRepository(
      applyPool(order, true), push);
    await expect(repo.apply("job-1", "worker-1")).rejects.toThrow();
    expect(order).toContain("ROLLBACK");
    expect(enqueued).toBe(0);
  });
});
