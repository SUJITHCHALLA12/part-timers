import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { ApiError } from "../../errors";
import type { AuthRepository } from "./auth.repository";
import { requireAuth } from "./auth.middleware";
import { sessionBody } from "./auth.routes";
import type { PasskeyCredential } from "./passkey.repository";
import type { PasskeyService } from "./passkey.service";

// WebAuthn responses are large nested objects; validate the envelope and
// let the WebAuthn library verify the cryptographic contents.
const responseSchema = z.looseObject({
  id: z.string().min(1).max(1024),
  type: z.literal("public-key"),
  response: z.looseObject({})
});
const registerVerifySchema = z.object({
  challenge_id: z.string().uuid(),
  response: responseSchema,
  name: z.string().trim().max(80).optional()
});
const loginVerifySchema = z.object({
  challenge_id: z.string().uuid(),
  response: responseSchema
});
const idParams = z.object({ id: z.string().uuid() });

function publicPasskey(credential: PasskeyCredential) {
  // Never expose the public key or raw credential ID.
  return {
    id: credential.id,
    name: credential.name,
    backed_up: credential.backedUp,
    created_at: credential.createdAt.toISOString(),
    last_used_at: credential.lastUsedAt?.toISOString() ?? null
  };
}

export function passkeyRouter(
  service: PasskeyService | undefined,
  authRepository: AuthRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const unavailable = () =>
    new ApiError(503, "PASSKEY_UNAVAILABLE", "Passkey sign-in is temporarily unavailable");
  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000, limit: 30,
    standardHeaders: true, legacyHeaders: false
  });

  router.post("/auth/passkeys/register/options", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      if (!service || !authRepository) throw unavailable();
      const user = await authRepository.getUserById(req.auth!.userId);
      if (!user) throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
      res.json(await service.registrationOptions(user));
    } catch (err) { next(err); }
  });

  router.post("/auth/passkeys/register/verify", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const body = registerVerifySchema.parse(req.body);
      if (!service || !authRepository) throw unavailable();
      const user = await authRepository.getUserById(req.auth!.userId);
      if (!user) throw new ApiError(401, "UNAUTHORISED", "Sign in to continue");
      const credential = await service.verifyRegistration(
        user, body.challenge_id, body.response as never, body.name);
      res.status(201).json({ passkey: publicPasskey(credential) });
    } catch (err) { next(err); }
  });

  router.post("/auth/passkeys/login/options", loginLimiter, async (_req, res, next) => {
    try {
      if (!service) throw unavailable();
      res.json(await service.loginOptions());
    } catch (err) { next(err); }
  });

  router.post("/auth/passkeys/login/verify", loginLimiter, async (req, res, next) => {
    try {
      const body = loginVerifySchema.parse(req.body);
      if (!service) throw unavailable();
      const session = await service.verifyLogin(body.challenge_id, body.response as never);
      res.json(sessionBody(session));
    } catch (err) { next(err); }
  });

  router.get("/auth/passkeys", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      if (!service) throw unavailable();
      const credentials = await service.list(req.auth!.userId);
      res.json({ passkeys: credentials.map(publicPasskey) });
    } catch (err) { next(err); }
  });

  router.delete("/auth/passkeys/:id", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      if (!service) throw unavailable();
      await service.remove(req.auth!.userId, id);
      res.status(204).send();
    } catch (err) { next(err); }
  });

  return router;
}
