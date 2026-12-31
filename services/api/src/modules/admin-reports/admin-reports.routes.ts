import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { AdminReportsRepository } from "./admin-reports.repository";

const listQuery = z.object({
  status: z.enum(["open", "reviewed", "actioned", "dismissed", "closed"]).default("open"),
  limit: z.coerce.number().int().min(1).max(50).default(20)
}).strict();
const idParams = z.object({ id: z.string().uuid() });
const reviewBody = z.object({
  status: z.enum(["reviewed", "actioned", "dismissed"]),
  note: z.string().trim().min(1).max(500).optional()
}).strict();

/**
 * Report review is operator-only. There is no admin role in the users
 * table (worker/employer/both), so access is an env allowlist of user
 * ids (ADMIN_USER_IDS). Anyone else, and everyone when the allowlist is
 * empty, gets the same 404 as an unknown route: the queue is never
 * public and its existence is not confirmed to non-admins.
 */
export function adminReportsRouter(
  repository: AdminReportsRepository | undefined,
  jwtSecret: string,
  adminUserIds: string[] = []
): Router {
  const router = Router();
  const admins = new Set(adminUserIds.map((id) => id.toLowerCase()));
  const requireAdmin = (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth || !admins.has(req.auth.userId.toLowerCase())) {
      next(new ApiError(404, "NOT_FOUND", "Route not found"));
      return;
    }
    next();
  };
  const unavailable = () =>
    new ApiError(503, "REPORTS_UNAVAILABLE", "Report review is temporarily unavailable");
  const guard = [requireAuth(jwtSecret), requireAdmin];

  router.get("/admin/reports", ...guard, async (req, res, next) => {
    try {
      const { status, limit } = listQuery.parse(req.query);
      if (!repository) throw unavailable();
      res.json({ data: await repository.list(req.auth!.userId, status, limit) });
    } catch (error) { next(error); }
  });

  router.patch("/admin/reports/:id", ...guard, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      const body = reviewBody.parse(req.body);
      if (!repository) throw unavailable();
      res.json({
        data: await repository.review(req.auth!.userId, id, body.status, body.note)
      });
    } catch (error) { next(error); }
  });

  return router;
}
