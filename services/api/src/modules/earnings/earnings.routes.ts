import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { EarningsRepository } from "./earnings.repository";

const listQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().max(512).optional()
  })
  .strict();

export function earningsRouter(
  repository: EarningsRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();

  // The signed-in worker's own expected earnings only; the worker id
  // always comes from the token, never from the request.
  router.get("/me/earnings", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const query = listQuery.parse(req.query);
      if (!repository) {
        throw new ApiError(
          503,
          "EARNINGS_UNAVAILABLE",
          "Earnings are temporarily unavailable"
        );
      }
      const earnings = await repository.getEarnings(req.auth!.userId, query);
      res.json({ data: earnings });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
