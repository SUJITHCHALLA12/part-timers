import type { NotificationType } from "../notifications/notifications.repository";

/**
 * Push sending, fail closed. No provider credentials are wired yet,
 * so the only transport is a no-op that reports not_configured and
 * sends nothing; in-app notifications remain the source of truth.
 * When credentials exist, add a real transport behind this interface
 * without changing callers or the payload rules below.
 */

export interface PushPayload {
  title: string;
  body: string;
  data: { type: NotificationType; job_id?: string; application_id?: string };
}

export interface PushResult {
  sent: number;
  reason: "sent" | "not_configured" | "no_devices";
}

export interface PushTransport {
  send(tokens: string[], payload: PushPayload): Promise<PushResult>;
}

export class NoopPushTransport implements PushTransport {
  async send(_tokens: string[], _payload: PushPayload): Promise<PushResult> {
    return { sent: 0, reason: "not_configured" };
  }
}

export function createPushTransport(): PushTransport {
  // Deliberately no env-based provider switch yet: a half-configured
  // sender must never pretend to deliver. Owner setup (provider
  // project + credentials as secrets) lands with the real transport.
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
