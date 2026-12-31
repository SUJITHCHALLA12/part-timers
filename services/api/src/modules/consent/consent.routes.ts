import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { ConsentRepository } from "./consent.repository";

const acceptBody = z.object({
  version: z.string().trim().min(1).max(64)
}).strict();

export function consentRouter(
  repository: ConsentRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const unavailable = () =>
    new ApiError(503, "CONSENT_UNAVAILABLE",
      "Consent status is temporarily unavailable");

  router.get("/me/consent", auth, async (req, res, next) => {
    try {
      if (!repository) throw unavailable();
      res.json({ data: await repository.status(req.auth!.userId) });
    } catch (error) { next(error); }
  });

  router.post("/me/consent/accept", auth, async (req, res, next) => {
    try {
      const body = acceptBody.parse(req.body);
      if (!repository) throw unavailable();
      const { status, created } =
        await repository.accept(req.auth!.userId, body.version);
      res.status(created ? 201 : 200).json({ data: status });
    } catch (error) { next(error); }
  });

  return router;
}
