import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1).optional(),
  CORS_ORIGINS: z.string().optional(),
  JWT_SECRET: z.string().min(32).optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
  WHATSAPP_API_VERSION: z.string().min(1).default("v23.0"),
  WHATSAPP_OTP_TEMPLATE: z.string().min(1).default("part_timers_otp"),
  WHATSAPP_OTP_TEMPLATE_LANG: z.string().min(1).default("en")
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

export interface Config {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl?: string;
  corsOrigins: string[];
  jwtSecret?: string;
  whatsapp?: WhatsAppConfig;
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
    corsOrigins: parsed.data.CORS_ORIGINS?.split(",").map((s) => s.trim()).filter(Boolean) ?? [],
    jwtSecret: parsed.data.JWT_SECRET,
    whatsapp: {
      accessToken: parsed.data.WHATSAPP_ACCESS_TOKEN,
      phoneNumberId: parsed.data.WHATSAPP_PHONE_NUMBER_ID,
      apiVersion: parsed.data.WHATSAPP_API_VERSION,
      otpTemplate: parsed.data.WHATSAPP_OTP_TEMPLATE,
      otpTemplateLang: parsed.data.WHATSAPP_OTP_TEMPLATE_LANG
    }
  };
}

export function isWhatsAppConfigured(config: Config): boolean {
  return Boolean(config.whatsapp?.accessToken && config.whatsapp?.phoneNumberId);
}
