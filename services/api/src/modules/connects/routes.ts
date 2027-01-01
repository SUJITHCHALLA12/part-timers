import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import {
  MAX_EXCHANGE_CONNECTS,
  type ConnectsRepository
} from "./repository";

const mineQuery = z
  .object({
    ledger_limit: z.coerce.number().int().min(1).max(100).default(50)
  })
  .strict();

const redeemBody = z
  .object({ code: z.string().trim().min(1).max(32) })
  .strict();

const exchangeBody = z
  .object({
    connects: z.number().int().min(1).max(MAX_EXCHANGE_CONNECTS).optional(),
    coins: z.number().int().min(10).max(MAX_EXCHANGE_CONNECTS * 10).optional()
  })
  .strict()
  .refine((b) => b.connects !== undefined || b.coins !== undefined);

const clientParams = z.object({ clientId: z.string().uuid() });
const requestParams = z.object({ requestId: z.string().uuid() });

const sendBody = z
  .object({
    job_id: z.string().uuid().optional(),
    message: z.string().trim().min(1).max(300).optional()
  })
  .strict();

const clientsQuery = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    category: z.string().trim().min(1).max(60).optional(),
    area: z.string().trim().min(1).max(80).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).max(1000).default(0)
  })
  .strict();

/**
 * Connects + referral coins. The acting user always comes from the
 * token, never the request body. Balances are returned with every
 * mutation so the client never has to guess after a spend/refund.
 */
export function connectsRouter(
  repository: ConnectsRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const unavailable = () =>
    new ApiError(
      503, "CONNECTS_UNAVAILABLE", "Connects are temporarily unavailable");
  const repo = (): ConnectsRepository => {
    if (!repository) throw unavailable();
    return repository;
  };

  // Balances, my referral code, incoming/outgoing requests, ledger.
  router.get("/me/connects", auth, async (req, res, next) => {
    try {
      const query = mineQuery.parse(req.query);
      res.json({
        data: await repo().getMine(req.auth!.userId, query.ledger_limit)
      });
    } catch (error) { next(error); }
  });

  // Redeem someone else's referral code, once ever.
  router.post(["/me/connects/redeem", "/me/referral/redeem"], auth, async (req, res, next) => {
    try {
      const body = redeemBody.parse(req.body ?? {});
      res.json({
        data: await repo().redeemReferral(req.auth!.userId, body.code)
      });
    } catch (error) { next(error); }
  });

  // Exchange coins for connects (10 coins = 1 connect).
  router.post(["/me/connects/exchange", "/me/coins/exchange"], auth, async (req, res, next) => {
    try {
      const body = exchangeBody.parse(req.body ?? {});
      res.json({
        data: await repo().exchangeCoins(req.auth!.userId, body.connects ?? Math.floor((body.coins ?? 0) / 10))
      });
    } catch (error) { next(error); }
  });

  // Discover clients: employers with at least one open job.
  router.get(
    "/clients", auth, requireRole("worker"), async (req, res, next) => {
      try {
        const query = clientsQuery.parse(req.query);
        res.json({
          data: await repo().listClients(req.auth!.userId, query)
        });
      } catch (error) { next(error); }
    }
  );

  // Worker sends a connect request to a client; costs 1 connect.
  router.post(
    "/clients/:clientId/connect",
    auth,
    requireRole("worker"),
    async (req, res, next) => {
      try {
        const { clientId } = clientParams.parse(req.params);
        const body = sendBody.parse(req.body ?? {});
        const result = await repo().sendConnect(
          req.auth!.userId, clientId,
          { jobId: body.job_id, message: body.message });
        res.status(201).json({ data: result });
      } catch (error) { next(error); }
    }
  );

  // Client accepts (spend stands) or declines (1 connect refunded).
  // Repeating the same decision is an idempotent no-op.
  for (const decision of ["accepted", "declined"] as const) {
    const verb = decision === "accepted" ? "accept" : "decline";
    router.post(
      `/me/connects/:requestId/${verb}`,
      auth,
      requireRole("employer"),
      async (req, res, next) => {
        try {
          const { requestId } = requestParams.parse(req.params);
          res.json({
            data: await repo().respond(req.auth!.userId, requestId, decision)
          });
        } catch (error) { next(error); }
      }
    );
  }

  router.post("/connects", auth, requireRole("worker"), async (req, res, next) => {
    try {
      const body = z.object({ client_id: z.string().uuid(), job_id: z.string().uuid().optional(), message: z.string().trim().min(1).max(300).optional() }).strict().parse(req.body ?? {});
      const result = await repo().sendConnect(req.auth!.userId, body.client_id, { jobId: body.job_id, message: body.message });
      res.status(201).json({ data: result });
    } catch (error) { next(error); }
  });
  router.patch("/connects/:requestId", auth, requireRole("employer"), async (req, res, next) => {
    try {
      const { requestId } = requestParams.parse(req.params);
      const body = z.object({ status: z.enum(["accepted", "declined"]) }).strict().parse(req.body ?? {});
      res.json({ data: await repo().respond(req.auth!.userId, requestId, body.status) });
    } catch (error) { next(error); }
  });
  return router;
}
