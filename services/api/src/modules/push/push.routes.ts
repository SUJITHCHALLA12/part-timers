import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { DeviceTokensRepository } from "./device-tokens.repository";

// Strict: token + platform only. A client-supplied user id is
// rejected; the account always comes from the session.
const registerSchema = z.object({
  token: z.string().trim().min(16).max(4096),
  platform: z.enum(["android", "ios", "web"])
}).strict();

const unregisterSchema = z.object({
  token: z.string().trim().min(16).max(4096)
}).strict();

export function pushRouter(
  repository: DeviceTokensRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const repo = (): DeviceTokensRepository => {
    if (!repository) {
      throw new ApiError(503, "PUSH_NOT_CONFIGURED",
        "Push notifications are not set up yet");
    }
    return repository;
  };

  router.post("/me/device-tokens", auth, async (req, res, next) => {
    try {
      const input = registerSchema.parse(req.body);
      res.status(201).json({
        data: await repo().register(
          req.auth!.userId, input.token, input.platform)
      });
    } catch (error) { next(error); }
  });

  router.post("/me/device-tokens/unregister", auth, async (req, res, next) => {
    try {
      const input = unregisterSchema.parse(req.body);
      res.json({
        data: await repo().unregister(req.auth!.userId, input.token)
      });
    } catch (error) { next(error); }
  });

  return router;
}
