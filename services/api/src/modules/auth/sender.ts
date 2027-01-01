import type { Config } from "../../config";
import { isWhatsAppConfigured } from "../../config";

export interface OtpSender {
  send(phoneE164: string, code: string): Promise<void>;
}

type FetchFn = typeof fetch;

/** Meta WhatsApp Cloud API authentication-template sender. */
export class WhatsAppOtpSender implements OtpSender {
  constructor(private config: Config, private fetchFn: FetchFn = fetch) {}

  async send(phoneE164: string, code: string): Promise<void> {
    const wa = this.config.whatsapp;
    if (!wa?.accessToken || !wa.phoneNumberId) {
      throw new Error("WhatsApp OTP is not configured");
    }
    const res = await this.fetchFn(
      `https://graph.facebook.com/${wa.apiVersion}/${wa.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${wa.accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: phoneE164.replace(/\D/g, ""),
          type: "template",
          template: {
            name: wa.otpTemplate,
            language: { code: wa.otpTemplateLang },
            components: [
              { type: "body", parameters: [{ type: "text", text: code }] },
              {
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [{ type: "text", text: code }]
              }
            ]
          }
        })
      }
    );
    if (!res.ok) {
      // Do not include the response body: it may echo recipient details.
      throw new Error(`WhatsApp Cloud API error ${res.status}`);
    }
  }
}

/**
 * Development-only sender: prints the code to the server console so local
 * sign-in works without WhatsApp config or cost. Never used in production
 * (see createOtpSender) and never prints the full phone number.
 */
export class ConsoleOtpSender implements OtpSender {
  async send(phoneE164: string, code: string): Promise<void> {
    const masked = `+91******${phoneE164.slice(-2)}`;
    console.log(JSON.stringify({
      level: "info", msg: "dev otp (console sender)", phone: masked, code
    }));
  }
}

/**
 * Pick a sender for the environment. Production without WhatsApp config
 * returns null so OTP requests fail closed; there is no console fallback.
 */
export function createOtpSender(config: Config): OtpSender | null {
  if (isWhatsAppConfigured(config)) return new WhatsAppOtpSender(config);
  if (config.nodeEnv === "production") return null;
  return new ConsoleOtpSender();
}

/** Gmail verification sender via Resend; fail-closed when unconfigured. */
export class ResendEmailOtpSender {
  constructor(private config: Config, private fetchFn: typeof fetch = fetch) {}
  async send(email: string, code: string): Promise<void> {
    const cfg = this.config.emailOtp;
    if (!cfg) throw new Error("Email OTP is not configured");
    const res = await this.fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: cfg.from,
        to: [email],
        subject: "Your Part-Timers verification code",
        text: `Your Part-Timers verification code is ${code}. It expires in 5 minutes.`
      })
    });
    if (!res.ok) throw new Error(`Email provider error ${res.status}`);
  }
}

export class ConsoleEmailOtpSender {
  async send(email: string, code: string): Promise<void> {
    const masked = email.replace(/^(.).*(@gmail\.com)$/, "$1***$2");
    console.log(JSON.stringify({
      level: "info", msg: "dev email otp (console sender)", email: masked, code
    }));
  }
}

export function createEmailOtpSender(config: Config) {
  if (config.emailOtp) return new ResendEmailOtpSender(config);
  if (config.nodeEnv === "production") return null;
  return new ConsoleEmailOtpSender();
}
