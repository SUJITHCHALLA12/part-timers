import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { MessagingRepository } from "./messaging.repository";

const openBody = z.object({ application_id: z.string().uuid() }).strict();
const sendBody = z.object({
  body: z.string().trim().min(1).max(2000)
}).strict();
const idParams = z.object({ conversationId: z.string().uuid() });
const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(30),
  cursor: z.string().min(1).max(512).optional()
}).strict();

export function messagingRouter(
  repository: MessagingRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const unavailable = () =>
    new ApiError(503, "MESSAGING_UNAVAILABLE", "Messaging is temporarily unavailable");
  const repo = (): MessagingRepository => {
    if (!repository) throw unavailable();
    return repository;
  };

  router.get("/conversations", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      res.json({ data: await repo().listConversations(req.auth!.userId) });
    } catch (error) { next(error); }
  });

  router.post("/conversations", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { application_id } = openBody.parse(req.body);
      const { conversation, created } =
        await repo().openConversation(req.auth!.userId, application_id);
      res.status(created ? 201 : 200).json({ data: conversation });
    } catch (error) { next(error); }
  });

  router.get("/conversations/unread-count", requireAuth(jwtSecret),
    async (req, res, next) => {
      try {
        res.json({ data: { unread: await repo().unreadCount(req.auth!.userId) } });
      } catch (error) { next(error); }
    });

  router.get("/conversations/:conversationId/messages", requireAuth(jwtSecret),
    async (req, res, next) => {
      try {
        const { conversationId } = idParams.parse(req.params);
        const { limit, cursor } = listQuery.parse(req.query);
        res.json({
          data: await repo().listMessages(
            req.auth!.userId, conversationId, limit, cursor ?? null)
        });
      } catch (error) { next(error); }
    });

  router.post("/conversations/:conversationId/messages", requireAuth(jwtSecret),
    async (req, res, next) => {
      try {
        const { conversationId } = idParams.parse(req.params);
        const { body } = sendBody.parse(req.body);
        const message =
          await repo().sendMessage(req.auth!.userId, conversationId, body);
        res.status(201).json({ data: message });
      } catch (error) { next(error); }
    });

  router.patch("/conversations/:conversationId/read", requireAuth(jwtSecret),
    async (req, res, next) => {
      try {
        const { conversationId } = idParams.parse(req.params);
        res.json({
          data: await repo().markRead(req.auth!.userId, conversationId)
        });
      } catch (error) { next(error); }
    });

  return router;
}
