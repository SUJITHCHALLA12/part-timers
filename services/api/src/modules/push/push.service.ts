import type { NotificationType } from "../notifications/notifications.repository";
import type { DeviceTokensRepository } from "./device-tokens.repository";
import {
  buildPushPayload, type PushResult, type PushTransport
} from "./push.sender";

/**
 * Best-effort push attempt after an in-app notification commits.
 *
 * Callers enqueue only after COMMIT, so a rolled-back notification
 * never pushes. Enqueue never throws and never blocks the request:
 * delivery runs on a bounded in-process queue. That queue is not
 * durable (a restart drops pending attempts; the in-app inbox is
 * the source of truth) — a durable outbox needs its own migration
 * and worker, deliberately not smuggled into this slice.
 *
 * Logs carry type + counts + reason only: never a user id, token,
 * title or body.
 */

export interface PushEvent {
  userId: string;
  type: NotificationType;
  jobId?: string;
  applicationId?: string;
}

export interface PushLogLine {
  level: "info" | "warn";
  msg: "push attempt" | "push dropped";
  type: NotificationType;
  reason: PushResult["reason"] | "queue_full" | "error";
  sent: number;
  failed: number;
  invalid: number;
  skipped: number;
}

const MAX_QUEUE = 100;

export class PushNotifier {
  private queue: PushEvent[] = [];
  private running: Promise<void> | null = null;
  private warnedUnconfigured = false;

  constructor(
    private tokens: DeviceTokensRepository,
    private transport: PushTransport,
    private log: (line: PushLogLine) => void =
      (line) => console.log(JSON.stringify(line)),
    private maxQueue: number = MAX_QUEUE
  ) {}

  get configured(): boolean {
    return this.transport.configured;
  }

  /**
   * Queue a push attempt. Returns false when dropped (sender not
   * configured, or queue full); the in-app notification still stands.
   */
  enqueue(event: PushEvent): boolean {
    if (!this.transport.configured) {
      if (!this.warnedUnconfigured) {
        this.warnedUnconfigured = true;
        this.log({
          level: "warn", msg: "push dropped", type: event.type,
          reason: "not_configured", sent: 0, failed: 0, invalid: 0, skipped: 0
        });
      }
      return false;
    }
    if (this.queue.length >= this.maxQueue) {
      this.log({
        level: "warn", msg: "push dropped", type: event.type,
        reason: "queue_full", sent: 0, failed: 0, invalid: 0, skipped: 0
      });
      return false;
    }
    this.queue.push(event);
    this.running ??= this.pump().finally(() => { this.running = null; });
    return true;
  }

  /** Test/shutdown hook: resolves when the queue is empty. */
  async drain(): Promise<void> {
    while (this.running) await this.running;
  }

  private async pump(): Promise<void> {
    for (let event = this.queue.shift(); event;
         event = this.queue.shift()) {
      await this.deliver(event);
    }
  }

  private async deliver(event: PushEvent): Promise<void> {
    try {
      const tokens = await this.tokens.tokensForUser(event.userId);
      if (tokens.length === 0) {
        this.log({
          level: "info", msg: "push attempt", type: event.type,
          reason: "no_devices", sent: 0, failed: 0, invalid: 0, skipped: 0
        });
        return;
      }
      const result = await this.transport.send(
        tokens, buildPushPayload(event));
      // Delete dead tokens so they are not retried forever.
      for (const token of result.invalidTokens ?? []) {
        await this.tokens.unregister(event.userId, token)
          .catch(() => undefined);
      }
      this.log({
        level: result.reason === "sent" ? "info" : "warn",
        msg: "push attempt", type: event.type, reason: result.reason,
        sent: result.sent, failed: result.failed ?? 0,
        invalid: result.invalidTokens?.length ?? 0,
        skipped: result.skipped ?? 0
      });
    } catch {
      // A push failure must never surface to the API caller.
      this.log({
        level: "warn", msg: "push attempt", type: event.type,
        reason: "error", sent: 0, failed: 0, invalid: 0, skipped: 0
      });
    }
  }
}
