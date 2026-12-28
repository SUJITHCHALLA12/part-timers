import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import type { AuthRepository, AuthUser } from "./auth.repository";
import { requireAuth } from "./auth.middleware";
import type { AuthService, LoginResult, SessionTokens } from "./auth.service";

const requestSchema = z.object({ phone: z.string().trim().min(10).max(16) });
const verifySchema = z.object({
  phone: z.string().trim().min(10).max(16),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code")
});
const refreshSchema = z.object({ refresh_token: z.string().min(20).max(512) });
const deleteSchema = z.object({ confirm: z.literal("DELETE") }).strict();

export function publicUser(user: AuthUser) {
  // Never return phone numbers in API responses.
  return { id: user.id, role: user.role, display_name: user.displayName, area: user.area };
}

export function loginBody(result: LoginResult) {
  if ("mfaRequired" in result) {
    return {
      mfa_required: true,
      mfa_token: result.mfaToken,
      expires_in_seconds: result.expiresInSeconds,
      user: publicUser(result.user)
    };
  }
  return sessionBody(result);
}

export function sessionBody(session: SessionTokens) {
  return {
    access_token: session.accessToken,
    refresh_token: session.refreshToken,
    token_type: "Bearer",
    expires_in_seconds: session.expiresInSeconds,
    user: publicUser(session.user)
  };
}

export function authRouter(
  service: AuthService | undefined,
  repository: AuthRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const unavailable = () => new ApiError(503, "DATABASE_UNAVAILABLE", "Sign-in is temporarily unavailable");

  router.post("/auth/otp/request", async (req, res, next) => {
    try {
      const body = requestSchema.parse(req.body);
      if (!service) throw unavailable();
      const result = await service.requestOtp(body.phone, req.ip);
      res.status(202).json({
        status: "otp_sent",
        message: result.message,
        expires_in_seconds: result.expiresInSeconds,
        resend_after_seconds: result.resendAfterSeconds
      });
    } catch (err) { next(err); }
  });

  router.post("/auth/otp/verify", async (req, res, next) => {
    try {
      const body = verifySchema.parse(req.body);
      if (!service) throw unavailable();
      res.json(loginBody(await service.verifyOtp(body.phone, body.code)));
    } catch (err) { next(err); }
  });

  router.post("/auth/refresh", async (req, res, next) => {
    try {
      const body = refreshSchema.parse(req.body);
      if (!service) throw unavailable();
      res.json(sessionBody(await service.refresh(body.refresh_token)));
    } catch (err) { next(err); }
  });

  router.post("/auth/logout", async (req, res, next) => {
    try {
      const body = refreshSchema.parse(req.body);
      if (!service) throw unavailable();
      await service.logout(body.refresh_token);
      res.status(204).send();
    } catch (err) { next(err); }
  });

  router.get("/auth/me", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      if (!repository) throw unavailable();
      const user = await repository.getUserById(req.auth!.userId);
      if (!user) throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
      res.json({ user: publicUser(user) });
    } catch (err) { next(err); }
  });

  router.delete("/auth/me", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      deleteSchema.parse(req.body);
      if (!repository) throw unavailable();
      const deleted = await repository.deleteAccount(req.auth!.userId);
      if (!deleted) throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
      res.status(204).send();
    } catch (err) { next(err); }
  });

  return router;
}
