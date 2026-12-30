import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import {
  GSTIN_PATTERN, IFSC_PATTERN, UPI_PATTERN, type PaymentsRepository
} from "./payments.repository";

// Strict schemas: unknown fields (e.g. a full account_number or card
// number) are rejected, never silently stored.
const holderName = z.string().trim().min(2).max(80);
const methodBody = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("upi"),
    holder_name: holderName,
    upi_id: z.string().trim().regex(UPI_PATTERN, "Enter a valid UPI ID like name@bank"),
    is_default: z.boolean().optional()
  }).strict(),
  z.object({
    type: z.literal("bank"),
    holder_name: holderName,
    // Last 4 digits only. The full account number is entered later on
    // the payment provider's own screen, never here.
    bank_last4: z.string().regex(/^[0-9]{4}$/, "Enter only the last 4 digits"),
    ifsc: z.string().trim().toUpperCase().regex(IFSC_PATTERN, "Enter a valid IFSC code"),
    is_default: z.boolean().optional()
  }).strict()
]);
// Omitting gstin preserves the saved one; clear_gstin removes it.
const billingBody = z.object({
  billing_name: z.string().trim().min(2).max(120),
  gstin: z.string().trim().toUpperCase()
    .regex(GSTIN_PATTERN, "Enter a valid 15-character GSTIN").optional(),
  clear_gstin: z.boolean().optional()
}).strict().refine((b) => !(b.gstin && b.clear_gstin), {
  message: "Send either gstin or clear_gstin, not both"
});
const idParams = z.object({ id: z.string().uuid() });

export function paymentsRouter(
  repository: PaymentsRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const unavailable = () =>
    new ApiError(503, "PAYMENTS_UNAVAILABLE", "Payment details are temporarily unavailable");

  router.get("/me/payout-methods", auth, async (req, res, next) => {
    try {
      if (!repository) throw unavailable();
      res.json({ data: await repository.getDetails(req.auth!.userId) });
    } catch (error) { next(error); }
  });

  router.put("/me/payout-methods", auth, async (req, res, next) => {
    try {
      const body = methodBody.parse(req.body);
      if (!repository) throw unavailable();
      res.json({ data: await repository.upsertMethod(req.auth!.userId, body) });
    } catch (error) { next(error); }
  });

  router.delete("/me/payout-methods/:id", auth, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      if (!repository) throw unavailable();
      res.json({ data: await repository.deleteMethod(req.auth!.userId, id) });
    } catch (error) { next(error); }
  });

  router.put("/me/billing-profile", auth, async (req, res, next) => {
    try {
      const body = billingBody.parse(req.body);
      if (!repository) throw unavailable();
      res.json({ data: await repository.upsertBilling(req.auth!.userId, body) });
    } catch (error) { next(error); }
  });

  router.delete("/me/billing-profile", auth, async (req, res, next) => {
    try {
      if (!repository) throw unavailable();
      res.json({ data: await repository.deleteBilling(req.auth!.userId) });
    } catch (error) { next(error); }
  });

  return router;
}
