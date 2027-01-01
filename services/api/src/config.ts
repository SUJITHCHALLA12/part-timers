import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_URL_FALLBACK: z.string().min(1).optional(),
  CORS_ORIGINS: z.string().optional(),
  // Comma-separated user UUIDs allowed into operator-only routes
  // (report review). Empty/unset means nobody: fail closed.
  ADMIN_USER_IDS: z.string().optional(),
  TRUST_PROXY: z.enum(["true","false"]).default("false"),
  IP_INTEL_URL: z.string().url().optional(),
  IP_INTEL_API_KEY: z.string().min(1).optional(),
  JWT_SECRET: z.string().min(32).optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
  WHATSAPP_API_VERSION: z.string().min(1).default("v23.0"),
  WHATSAPP_OTP_TEMPLATE: z.string().min(1).default("part_timers_otp"),
  WHATSAPP_OTP_TEMPLATE_LANG: z.string().min(1).default("en"),
  WEBAUTHN_RP_ID: z.string().min(1).optional(),
  WEBAUTHN_RP_NAME: z.string().min(1).default("Part-Timers"),
  WEBAUTHN_ORIGINS: z.string().optional(),
  TOTP_ENCRYPTION_KEY: z.string().min(1).optional(),
  // 32-byte base64 AES key for device-token ciphertext; unset/invalid
  // means push registration fails closed (503), never plain text.
  DEVICE_TOKEN_ENCRYPTION_KEY: z.string().min(1).optional(),
  // Push sender (FCM HTTP v1) service-account credentials. All three
  // or none: a partial set leaves sending disabled, never half-on.
  FCM_PROJECT_ID: z.string().min(1).optional(),
  FCM_SERVICE_ACCOUNT_EMAIL: z.string().min(1).optional(),
  FCM_PRIVATE_KEY: z.string().min(1).optional(),
  PAYMENT_HASH_SECRET: z.string().min(32).optional(),
  // Coin purchases: all three or none. A partial set leaves buying
  // disabled (503), never half-on and never a fake checkout.
  COIN_PAYMENT_PROVIDER: z.string().min(1).optional(),
  COIN_PAYMENT_KEY_ID: z.string().min(1).optional(),
  COIN_PAYMENT_WEBHOOK_SECRET: z.string().min(16).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).optional()
}).superRefine((env, ctx) => {
  if (env.NODE_ENV === "production" && !env.DATABASE_URL) {
    ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "DATABASE_URL is required in production" });
  }
  if (env.NODE_ENV === "production" && !env.JWT_SECRET) {
    ctx.addIssue({ code: "custom", path: ["JWT_SECRET"], message: "JWT_SECRET (min 32 chars) is required in production" });
  }
});

export interface WhatsAppConfig {
  accessToken?: string;
  phoneNumberId?: string;
  apiVersion: string;
  otpTemplate: string;
  otpTemplateLang: string;
}

export interface WebAuthnConfig {
  rpId?: string;
  rpName: string;
  origins: string[];
}

export interface FcmSenderConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export interface CoinPaymentConfig {
  provider: string;
  /** Public checkout key id (safe to send to clients). */
  keyId: string;
  /** Webhook HMAC secret. Server-only, never sent to clients. */
  webhookSecret: string;
}

export interface Config {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl?: string;
  databaseUrlFallback?: string;
  corsOrigins: string[];
  jwtSecret?: string;
  whatsapp?: WhatsAppConfig;
  webauthn?: WebAuthnConfig;
  totpEncryptionKey?: string;
  deviceTokenEncryptionKey?: string;
  fcm?: FcmSenderConfig;
  paymentHashSecret?: string;
  emailOtp?: { apiKey: string; from: string };
  coinPayment?: CoinPaymentConfig;
  adminUserIds?: string[];
  trustProxy?: boolean;
  ipIntelUrl?: string;
  ipIntelApiKey?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return {
    nodeEnv: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    databaseUrl: parsed.data.DATABASE_URL,
    databaseUrlFallback: parsed.data.DATABASE_URL_FALLBACK,
    trustProxy: parsed.data.TRUST_PROXY === "true",
    ipIntelUrl: parsed.data.IP_INTEL_URL,
    ipIntelApiKey: parsed.data.IP_INTEL_API_KEY,
    corsOrigins: parsed.data.CORS_ORIGINS?.split(",").map((s) => s.trim()).filter(Boolean) ?? [],
    jwtSecret: parsed.data.JWT_SECRET,
    whatsapp: {
      accessToken: parsed.data.WHATSAPP_ACCESS_TOKEN,
      phoneNumberId: parsed.data.WHATSAPP_PHONE_NUMBER_ID,
      apiVersion: parsed.data.WHATSAPP_API_VERSION,
      otpTemplate: parsed.data.WHATSAPP_OTP_TEMPLATE,
      otpTemplateLang: parsed.data.WHATSAPP_OTP_TEMPLATE_LANG
    },
    adminUserIds: parseAdminUserIds(parsed.data.ADMIN_USER_IDS),
    totpEncryptionKey: parsed.data.TOTP_ENCRYPTION_KEY,
    deviceTokenEncryptionKey: parsed.data.DEVICE_TOKEN_ENCRYPTION_KEY,
    fcm: parsed.data.FCM_PROJECT_ID &&
      parsed.data.FCM_SERVICE_ACCOUNT_EMAIL && parsed.data.FCM_PRIVATE_KEY
      ? {
          projectId: parsed.data.FCM_PROJECT_ID,
          clientEmail: parsed.data.FCM_SERVICE_ACCOUNT_EMAIL,
          // Env stores usually escape newlines in the PEM.
          privateKey: parsed.data.FCM_PRIVATE_KEY.replace(/\\n/g, "\n")
        }
      : undefined,
    paymentHashSecret: parsed.data.PAYMENT_HASH_SECRET,
    coinPayment: parsed.data.COIN_PAYMENT_PROVIDER &&
      parsed.data.COIN_PAYMENT_KEY_ID &&
      parsed.data.COIN_PAYMENT_WEBHOOK_SECRET
      ? {
          provider: parsed.data.COIN_PAYMENT_PROVIDER,
          keyId: parsed.data.COIN_PAYMENT_KEY_ID,
          webhookSecret: parsed.data.COIN_PAYMENT_WEBHOOK_SECRET
        }
      : undefined,
    emailOtp: parsed.data.RESEND_API_KEY && parsed.data.EMAIL_FROM
      ? { apiKey: parsed.data.RESEND_API_KEY, from: parsed.data.EMAIL_FROM }
      : undefined,
    webauthn: {
      // Localhost defaults are development-only; production passkey
      // endpoints fail closed without an explicit RP ID and origins.
      rpId: parsed.data.WEBAUTHN_RP_ID ??
        (parsed.data.NODE_ENV === "production" ? undefined : "localhost"),
      rpName: parsed.data.WEBAUTHN_RP_NAME,
      origins: parsed.data.WEBAUTHN_ORIGINS?.split(",").map((o) => o.trim()).filter(Boolean) ??
        (parsed.data.NODE_ENV === "production"
          ? []
          : ["http://localhost:3000", "http://localhost:5173"])
    }
  };
}

export function isWhatsAppConfigured(config: Config): boolean {
  return Boolean(config.whatsapp?.accessToken && config.whatsapp?.phoneNumberId);
}

export function isCoinPaymentConfigured(config: Config): boolean {
  return Boolean(config.coinPayment);
}

export function isWebAuthnConfigured(config: Config): boolean {
  return Boolean(config.webauthn?.rpId && config.webauthn.origins.length > 0);
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseAdminUserIds(raw: string | undefined): string[] {
  const ids = raw?.split(",").map((v) => v.trim().toLowerCase()).filter(Boolean) ?? [];
  for (const id of ids) {
    if (!uuidPattern.test(id)) {
      throw new Error("Invalid environment configuration: ADMIN_USER_IDS must be comma-separated user UUIDs");
    }
  }
  return [...new Set(ids)];
}
