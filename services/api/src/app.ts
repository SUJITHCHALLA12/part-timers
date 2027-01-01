import cors from "cors";
import express, { type Express } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import type { Config } from "./config";
import { getPool } from "./db";
import { ApiError, errorHandler } from "./errors";
import { requestContext, stripInternalRewriteParam } from "./middleware";
import { healthRouter } from "./modules/health/health.routes";
import { PgJobsRepository, type JobsRepository } from "./modules/jobs/jobs.repository";
import { jobsRouter } from "./modules/jobs/jobs.routes";
import { employerJobsRouter } from "./modules/jobs/employer-jobs.routes";
import { PgSavedJobsRepository, type SavedJobsRepository } from "./modules/saved-jobs/saved-jobs.repository";
import { savedJobsRouter } from "./modules/saved-jobs/saved-jobs.routes";
import type { EmployerJobsRepository } from "./modules/jobs/jobs.repository";
import { PgAuthRepository, type AuthRepository } from "./modules/auth/auth.repository";
import { authRouter } from "./modules/auth/auth.routes";
import { AuthService } from "./modules/auth/auth.service";
import { createEmailOtpSender, createOtpSender, type OtpSender } from "./modules/auth/sender";
import { PgOnboardingRepository, onboardingRouter, type EmailOtpSender, type OnboardingRepository } from "./modules/auth/onboarding";
import { HttpIpIntelProvider, NullIpIntelProvider, type IpIntelProvider } from "./modules/location/location";
import { locationRouter } from "./modules/location/location.routes";
import { PgProfilesRepository, type ProfilesRepository } from "./modules/profiles/profiles.repository";
import { profilesRouter } from "./modules/profiles/profiles.routes";
import { PgProfilesV1Repository, type ProfilesV1Repository } from "./modules/profiles/profiles-v1.repository";
import { profilesV1Router } from "./modules/profiles/profiles-v1.routes";
import { PgApplicationsRepository, type ApplicationsRepository } from "./modules/applications/applications.repository";
import { applicationsRouter } from "./modules/applications/applications.routes";
import { PgNotificationsRepository, type NotificationsRepository } from "./modules/notifications/notifications.repository";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { PgMessagingRepository, type MessagingRepository } from "./modules/messaging/messaging.repository";
import { messagingRouter } from "./modules/messaging/messaging.routes";
import { PgPasskeyRepository, type PasskeyRepository } from "./modules/auth/passkey.repository";
import { passkeyRouter } from "./modules/auth/passkey.routes";
import { PasskeyService, type WebAuthnLib } from "./modules/auth/passkey.service";
import { PgTotpRepository, type TotpRepository } from "./modules/auth/totp.repository";
import { totpRouter } from "./modules/auth/totp.routes";
import { PgPaymentsRepository, type PaymentsRepository } from "./modules/payments/payments.repository";
import { paymentsRouter } from "./modules/payments/payments.routes";
import { TotpService } from "./modules/auth/totp.service";
import { PgEarningsRepository, type EarningsRepository } from "./modules/earnings/earnings.repository";
import { earningsRouter } from "./modules/earnings/earnings.routes";
import { PgConsentRepository, type ConsentRepository } from "./modules/consent/consent.repository";
import { consentRouter } from "./modules/consent/consent.routes";
import { PgAdminReportsRepository, type AdminReportsRepository } from "./modules/admin-reports/admin-reports.repository";
import { adminReportsRouter } from "./modules/admin-reports/admin-reports.routes";
import { PgCertificatesRepository, type CertificatesRepository } from "./modules/certificates/certificates.repository";
import { certificatesRouter } from "./modules/certificates/certificates.routes";
import { PgDeviceTokensRepository, type DeviceTokensRepository } from "./modules/push/device-tokens.repository";
import { pushRouter } from "./modules/push/push.routes";
import { PgConnectsRepository, type ConnectsRepository } from "./modules/connects/repository";
import { connectsRouter } from "./modules/connects/routes";
import { createPushTransport } from "./modules/push/push.sender";
import { PushNotifier } from "./modules/push/push.service";

export interface AppDeps {
  authRepository?: AuthRepository;
  otpSender?: OtpSender | null;
  ipIntelProvider?: IpIntelProvider;
  profilesRepository?: ProfilesRepository;
  profilesV1Repository?: ProfilesV1Repository;
  applicationsRepository?: ApplicationsRepository;
  notificationsRepository?: NotificationsRepository;
  messagingRepository?: MessagingRepository;
  employerJobsRepository?: EmployerJobsRepository;
  savedJobsRepository?: SavedJobsRepository;
  passkeyRepository?: PasskeyRepository;
  webAuthnLib?: WebAuthnLib;
  totpRepository?: TotpRepository;
  paymentsRepository?: PaymentsRepository;
  earningsRepository?: EarningsRepository;
  consentRepository?: ConsentRepository;
  adminReportsRepository?: AdminReportsRepository;
  certificatesRepository?: CertificatesRepository;
  deviceTokensRepository?: DeviceTokensRepository;
  connectsRepository?: ConnectsRepository;
  onboardingRepository?: OnboardingRepository;
  emailOtpSender?: EmailOtpSender | null;
  pushNotifier?: PushNotifier;
}

export function createApp(config: Config, jobsRepository?: JobsRepository, deps: AppDeps = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", 1);
  app.use(stripInternalRewriteParam);
  app.use(helmet());
  app.use(cors({
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false
  }));
  app.use(express.json({
    limit: "20kb",
    // Keep the exact bytes so signed webhooks (coin purchases) can
    // verify their HMAC over what was actually sent.
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    }
  }));
  app.use(requestContext);
  app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));

  const repository = jobsRepository ?? (config.databaseUrl
    ? new PgJobsRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  const ipIntel = deps.ipIntelProvider ?? (config.ipIntelUrl
    ? new HttpIpIntelProvider(config.ipIntelUrl, config.ipIntelApiKey)
    : new NullIpIntelProvider());
  app.use("/api/v1", healthRouter(config));
  app.use("/api/v1", locationRouter(ipIntel));
  app.use("/api/v1", jobsRouter(repository));

  const authRepository = deps.authRepository ?? (config.databaseUrl
    ? new PgAuthRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  // Production loadConfig requires JWT_SECRET; the dev fallback only ever
  // applies outside production so local sign-in works without setup.
  const jwtSecret = config.jwtSecret ??
    (config.nodeEnv === "production" ? undefined : "dev-only-insecure-secret-do-not-use-in-prod");
  const authService = authRepository && jwtSecret
    ? new AuthService({
        repository: authRepository,
        sender: deps.otpSender !== undefined ? deps.otpSender : createOtpSender(config),
        jwtSecret
      })
    : undefined;
  app.use("/api/v1", authRouter(authService, authRepository, jwtSecret ?? ""));
  const onboardingRepository = deps.onboardingRepository ?? (config.databaseUrl
    ? new PgOnboardingRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", onboardingRouter(onboardingRepository,
    deps.emailOtpSender !== undefined ? deps.emailOtpSender : createEmailOtpSender(config),
    jwtSecret ?? ""));
  const passkeyRepository = deps.passkeyRepository ?? (config.databaseUrl
    ? new PgPasskeyRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  const passkeyService = passkeyRepository && authRepository && authService && config.webauthn
    ? new PasskeyService({
        repository: passkeyRepository,
        config: config.webauthn,
        getUserById: (id) => authRepository.getUserById(id),
        issueSession: (user) => authService.issueSessionForUser(user),
        lib: deps.webAuthnLib
      })
    : undefined;
  app.use("/api/v1", passkeyRouter(passkeyService, authRepository, jwtSecret ?? ""));
  const totpRepository = deps.totpRepository ?? (config.databaseUrl
    ? new PgTotpRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  const totpService = totpRepository && authRepository && authService && jwtSecret
    ? new TotpService({
        repository: totpRepository,
        encryptionKey: config.totpEncryptionKey,
        nodeEnv: config.nodeEnv,
        jwtSecret,
        getUserById: (id) => authRepository.getUserById(id),
        issueFullSession: (user) => authService.issueFullSession(user)
      })
    : undefined;
  if (authService && totpService) {
    authService.setTotpGate((userId) => totpService.isEnabled(userId));
  }
  app.use("/api/v1", totpRouter(totpService, authRepository, jwtSecret ?? ""));
  const profilesRepository = deps.profilesRepository ?? (config.databaseUrl
    ? new PgProfilesRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", profilesRouter(profilesRepository, jwtSecret ?? ""));
  const profilesV1Repository = deps.profilesV1Repository ?? (config.databaseUrl
    ? new PgProfilesV1Repository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", profilesV1Router(profilesV1Repository, jwtSecret ?? ""));
  const deviceTokensRepository = deps.deviceTokensRepository ?? (config.databaseUrl
    ? new PgDeviceTokensRepository(
        getPool(config.databaseUrl, config.databaseUrlFallback),
        config.deviceTokenEncryptionKey)
    : undefined);
  // Push attempts enqueue after notification commits; without FCM
  // credentials the transport is a no-op and nothing is sent.
  const pushNotifier = deps.pushNotifier ?? (deviceTokensRepository
    ? new PushNotifier(
        deviceTokensRepository, createPushTransport(config.fcm))
    : undefined);
  const applicationsRepository = deps.applicationsRepository ?? (config.databaseUrl
    ? new PgApplicationsRepository(
        getPool(config.databaseUrl, config.databaseUrlFallback),
        pushNotifier)
    : undefined);
  app.use("/api/v1", applicationsRouter(applicationsRepository, jwtSecret ?? ""));
  const notificationsRepository = deps.notificationsRepository ?? (config.databaseUrl
    ? new PgNotificationsRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", notificationsRouter(notificationsRepository, jwtSecret ?? ""));
  const messagingRepository = deps.messagingRepository ?? (config.databaseUrl
    ? new PgMessagingRepository(
        getPool(config.databaseUrl, config.databaseUrlFallback),
        pushNotifier)
    : undefined);
  app.use("/api/v1", messagingRouter(messagingRepository, jwtSecret ?? ""));
  const employerJobsRepository = deps.employerJobsRepository ?? (config.databaseUrl
    ? new PgJobsRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", employerJobsRouter(employerJobsRepository, jwtSecret ?? ""));
  const savedJobsRepository = deps.savedJobsRepository ?? (config.databaseUrl
    ? new PgSavedJobsRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", savedJobsRouter(savedJobsRepository, jwtSecret ?? ""));
  const paymentsRepository = deps.paymentsRepository ?? (config.databaseUrl
    ? new PgPaymentsRepository(getPool(config.databaseUrl, config.databaseUrlFallback), config.paymentHashSecret)
    : undefined);
  app.use("/api/v1", paymentsRouter(paymentsRepository, jwtSecret ?? ""));
  const earningsRepository = deps.earningsRepository ?? (config.databaseUrl
    ? new PgEarningsRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", earningsRouter(earningsRepository, jwtSecret ?? ""));
  const consentRepository = deps.consentRepository ?? (config.databaseUrl
    ? new PgConsentRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", consentRouter(consentRepository, jwtSecret ?? ""));
  const adminReportsRepository = deps.adminReportsRepository ?? (config.databaseUrl
    ? new PgAdminReportsRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", adminReportsRouter(adminReportsRepository, jwtSecret ?? "", config.adminUserIds ?? []));
  const certificatesRepository = deps.certificatesRepository ?? (config.databaseUrl
    ? new PgCertificatesRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", certificatesRouter(certificatesRepository, jwtSecret ?? ""));
  app.use("/api/v1", pushRouter(deviceTokensRepository, jwtSecret ?? ""));
  const connectsRepository = deps.connectsRepository ?? (config.databaseUrl
    ? new PgConnectsRepository(getPool(config.databaseUrl, config.databaseUrlFallback))
    : undefined);
  app.use("/api/v1", connectsRouter(
    connectsRepository, jwtSecret ?? "", config.coinPayment));
  app.use((_req, _res, next) => next(new ApiError(404, "NOT_FOUND", "Route not found")));
  app.use(errorHandler);
  return app;
}
