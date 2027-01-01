import jwt from "jsonwebtoken";
import type { NotificationType } from "../notifications/notifications.repository";
import type { DeviceTokenTarget } from "./device-tokens.repository";

export type { DeviceTokenTarget };

/**
 * Push sending, fail closed. Without complete provider credentials
 * the only transport is a no-op that reports not_configured and sends
 * nothing; in-app notifications remain the source of truth. With
 * credentials, FcmPushTransport talks to the FCM HTTP v1 API using a
 * service-account JWT (no extra dependency). It never reports a send
 * it did not confirm, and never logs tokens or payload text.
 * Web Push (VAPID) targets are skipped as unsupported for now.
 */

export interface PushPayload {
  title: string;
  body: string;
  data: { type: NotificationType; job_id?: string; application_id?: string };
}

export interface PushResult {
  sent: number;
  reason: "sent" | "partial" | "failed" | "not_configured" | "no_devices"
    | "unsupported";
  /** Tokens the provider says are dead; caller deletes them. */
  invalidTokens?: string[];
  failed?: number;
  /** Targets this transport cannot serve (e.g. web without VAPID). */
  skipped?: number;
}

export interface PushTransport {
  /** False means enqueueing is pointless; skip token lookup entirely. */
  readonly configured: boolean;
  send(
    tokens: DeviceTokenTarget[], payload: PushPayload
  ): Promise<PushResult>;
}

export class NoopPushTransport implements PushTransport {
  readonly configured = false;
  async send(
    _tokens: DeviceTokenTarget[], _payload: PushPayload
  ): Promise<PushResult> {
    return { sent: 0, reason: "not_configured" };
  }
}

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  /** PEM private key; literal \n sequences are unescaped on load. */
  privateKey: string;
}

export interface FcmDeps {
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Total attempts per token for transient failures (default 3). */
  maxAttempts?: number;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
// Provider error codes that mean the token itself is dead and the
// stored row should be deleted rather than retried.
const INVALID_CODES = new Set(["UNREGISTERED", "SENDER_ID_MISMATCH"]);
const TRANSIENT_CODES = new Set([
  "UNAVAILABLE", "INTERNAL", "QUOTA_EXCEEDED", "RESOURCE_EXHAUSTED"
]);

export class FcmPushTransport implements PushTransport {
  readonly configured = true;
  private fetchFn: typeof fetch;
  private sleep: (ms: number) => Promise<void>;
  private now: () => number;
  private maxAttempts: number;
  private accessToken: { value: string; expiresAt: number } | null = null;

  constructor(private config: FcmConfig, deps: FcmDeps = {}) {
    this.fetchFn = deps.fetchFn ?? fetch;
    this.sleep = deps.sleep ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = deps.now ?? Date.now;
    this.maxAttempts = Math.max(1, deps.maxAttempts ?? 3);
  }

  private async bearer(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > this.now() + 60_000) {
      return this.accessToken.value;
    }
    const assertion = jwt.sign(
      { scope: SCOPE },
      this.config.privateKey,
      {
        algorithm: "RS256",
        issuer: this.config.clientEmail,
        audience: TOKEN_URL,
        expiresIn: 3600
      }
    );
    const res = await this.fetchFn(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion
      }).toString()
    });
    if (!res.ok) throw new Error(`push auth failed (${res.status})`);
    const data = await res.json() as {
      access_token?: string; expires_in?: number;
    };
    if (!data.access_token) throw new Error("push auth returned no token");
    this.accessToken = {
      value: data.access_token,
      expiresAt: this.now() + (data.expires_in ?? 3600) * 1000
    };
    return data.access_token;
  }

  /** One token; returns "sent" | "invalid" | "failed". */
  private async sendOne(
    token: string, payload: PushPayload, bearer: string
  ): Promise<"sent" | "invalid" | "failed"> {
    const url = "https://fcm.googleapis.com/v1/projects/" +
      `${encodeURIComponent(this.config.projectId)}/messages:send`;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        const res = await this.fetchFn(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${bearer}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: payload.title, body: payload.body },
              data: payload.data,
              android: { priority: "high" }
            }
          })
        });
        if (res.ok) return "sent";
        const data = await res.json().catch(() => ({})) as {
          error?: { status?: string; message?: string;
            details?: Array<{ errorCode?: string }> };
        };
        const code = data.error?.details?.find((d) => d.errorCode)
          ?.errorCode ?? data.error?.status ?? "";
        if (INVALID_CODES.has(code)) return "invalid";
        // A malformed-token INVALID_ARGUMENT is also a dead token;
        // other INVALID_ARGUMENTs are our bug, not the token's.
        if (code === "INVALID_ARGUMENT" &&
            /registration token|not a valid FCM/i
              .test(data.error?.message ?? "")) {
          return "invalid";
        }
        const transient = res.status === 429 || res.status >= 500 ||
          TRANSIENT_CODES.has(code);
        if (!transient) return "failed";
      } catch {
        // Network error: worth a bounded retry below.
      }
      if (attempt < this.maxAttempts) {
        await this.sleep(250 * 2 ** (attempt - 1));
      }
    }
    return "failed";
  }

  async send(
    tokens: DeviceTokenTarget[], payload: PushPayload
  ): Promise<PushResult> {
    if (tokens.length === 0) return { sent: 0, reason: "no_devices" };
    // FCM serves android/ios registration tokens only. Web targets
    // hold Web Push subscription JSON and need a VAPID sender, which
    // is not built yet: skip them honestly, never delete or fake.
    const fcmTokens = tokens.filter((t) => t.platform !== "web");
    const skipped = tokens.length - fcmTokens.length;
    if (fcmTokens.length === 0) {
      return { sent: 0, failed: 0, skipped, reason: "unsupported" };
    }
    let bearer: string;
    try {
      bearer = await this.bearer();
    } catch {
      // Auth/config failure: nothing was sent, say so plainly.
      return { sent: 0, failed: fcmTokens.length, skipped, reason: "failed" };
    }
    let sent = 0;
    let failed = 0;
    const invalidTokens: string[] = [];
    // Sequential: at most MAX_DEVICE_TOKENS (10) per user.
    for (const target of fcmTokens) {
      const outcome = await this.sendOne(target.token, payload, bearer);
      if (outcome === "sent") sent++;
      else if (outcome === "invalid") invalidTokens.push(target.token);
      else failed++;
    }
    return {
      sent,
      failed,
      skipped,
      invalidTokens,
      reason: sent === tokens.length ? "sent"
        : sent > 0 ? "partial" : "failed"
    };
  }
}

/**
 * Real transport only when every credential is present; a
 * half-configured sender stays a no-op rather than pretending.
 */
export function createPushTransport(fcm?: FcmConfig): PushTransport {
  if (fcm?.projectId && fcm.clientEmail && fcm.privateKey) {
    return new FcmPushTransport(fcm);
  }
  return new NoopPushTransport();
}

/**
 * Privacy-safe payload: generic copy plus routing ids only. Never a
 * phone number, name, exact location or message text, because push
 * payloads can surface on a lock screen and pass through providers.
 */
export function buildPushPayload(input: {
  type: NotificationType;
  jobId?: string;
  applicationId?: string;
}): PushPayload {
  const copy: Record<NotificationType, { title: string; body: string }> = {
    application_received: {
      title: "New application", body: "Someone applied to your job."
    },
    application_shortlisted: {
      title: "You were shortlisted", body: "An employer shortlisted you."
    },
    offer_received: {
      title: "You have an offer", body: "Open the app to review it."
    },
    application_rejected: {
      title: "Application update", body: "Open the app for details."
    },
    offer_accepted: {
      title: "Offer accepted", body: "Open the app for next steps."
    },
    offer_declined: {
      title: "Offer update", body: "Open the app for details."
    },
    application_withdrawn: {
      title: "Application withdrawn", body: "Open the app for details."
    },
    message_received: {
      title: "New message", body: "Open the app to read it."
    }
  };
  return {
    ...copy[input.type],
    data: {
      type: input.type,
      ...(input.jobId ? { job_id: input.jobId } : {}),
      ...(input.applicationId ? { application_id: input.applicationId } : {})
    }
  };
}
