import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ApiError } from "../../errors";
import type { AuthRepository } from "./auth.repository";
import { requireAuth } from "./auth.middleware";
import { sessionBody } from "./auth.routes";
import type { TotpService } from "./totp.service";

const codeSchema = z.object({ code: z.string().trim().min(6).max(20) });
const verifySchema = z.object({
  mfa_token: z.string().min(20).max(2048),
  code: z.string().trim().min(6).max(20)
});

export function totpRouter(
  service: TotpService | undefined,
  authRepository: AuthRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const unavailable = () =>
    new ApiError(503, "TOTP_UNAVAILABLE", "Two-step verification is temporarily unavailable");
  const verifyLimiter = rateLimit({
    windowMs: 15 * 60_000, limit: 30,
    standardHeaders: true, legacyHeaders: false
  });

  async function currentUser(userId: string) {
    if (!service || !authRepository) throw unavailable();
    const user = await authRepository.getUserById(userId);
    if (!user) throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
    return user;
  }

  router.get("/auth/totp/status", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      if (!service) throw unavailable();
      const status = await service.status(req.auth!.userId);
      res.json({
        enabled: status.enabled,
        recovery_codes_remaining: status.recoveryCodesRemaining
      });
    } catch (err) { next(err); }
  });

  router.post("/auth/totp/setup", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const user = await currentUser(req.auth!.userId);
      const setup = await service!.setup(user);
      res.json({ otpauth_uri: setup.otpauthUri, secret: setup.secret });
    } catch (err) { next(err); }
  });

  router.post("/auth/totp/confirm", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const body = codeSchema.parse(req.body);
      const user = await currentUser(req.auth!.userId);
      const result = await service!.confirm(user, body.code);
      res.json({ enabled: true, recovery_codes: result.recoveryCodes });
    } catch (err) { next(err); }
  });

  router.post("/auth/totp/verify", verifyLimiter, async (req, res, next) => {
    try {
      const body = verifySchema.parse(req.body);
      if (!service) throw unavailable();
      const session = await service.verifyMfa(body.mfa_token, body.code);
      res.json(sessionBody(session));
    } catch (err) { next(err); }
  });

  router.delete("/auth/totp", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const body = codeSchema.parse(req.body);
      const user = await currentUser(req.auth!.userId);
      await service!.disable(user, body.code);
      res.status(204).send();
    } catch (err) { next(err); }
  });

  return router;
}
