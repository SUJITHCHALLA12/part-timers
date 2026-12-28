import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { NotificationsRepository } from "./notifications.repository";

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20)
});
const idParams = z.object({ notificationId: z.string().uuid() });

export function notificationsRouter(
  repository: NotificationsRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const unavailable = () =>
    new ApiError(503, "NOTIFICATIONS_UNAVAILABLE", "Notifications are temporarily unavailable");

  router.get("/notifications", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { limit } = listQuery.parse(req.query);
      if (!repository) throw unavailable();
      res.json({ data: await repository.list(req.auth!.userId, limit) });
    } catch (error) { next(error); }
  });

  router.get("/notifications/unread-count", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      if (!repository) throw unavailable();
      res.json({ data: { unread: await repository.unreadCount(req.auth!.userId) } });
    } catch (error) { next(error); }
  });

  router.post("/notifications/read-all", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      if (!repository) throw unavailable();
      res.json({ data: await repository.markAllRead(req.auth!.userId) });
    } catch (error) { next(error); }
  });

  router.patch("/notifications/:notificationId/read", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { notificationId } = idParams.parse(req.params);
      if (!repository) throw unavailable();
      res.json({ data: await repository.markRead(req.auth!.userId, notificationId) });
    } catch (error) { next(error); }
  });

  return router;
}
