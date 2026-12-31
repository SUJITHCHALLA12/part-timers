import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { CertificatesRepository } from "./certificates.repository";

const text = (max: number) => z.string().trim().min(1).max(max);
// Next year is allowed for a course finishing soon; nothing beyond.
const maxYear = () => new Date().getUTCFullYear() + 1;
const year = z.number().int().min(1950)
  .refine((y) => y <= maxYear(), "Year cannot be in the future");

// Strict: name/issuer/year only. A client-supplied verified flag,
// file, credential number or user id is rejected, never stored.
const createSchema = z.object({
  name: text(80),
  issuer: text(80),
  year
}).strict();

const patchSchema = z.object({
  name: text(80).optional(),
  issuer: text(80).optional(),
  year: year.optional()
}).strict().refine(
  (p) => p.name !== undefined || p.issuer !== undefined || p.year !== undefined,
  "Change at least one field"
);

const idParams = z.object({ id: z.string().uuid() });

export function certificatesRouter(
  repository: CertificatesRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const auth = requireAuth(jwtSecret);
  const repo = (): CertificatesRepository => {
    if (!repository) {
      throw new ApiError(503, "CERTIFICATES_UNAVAILABLE",
        "Certificates are temporarily unavailable");
    }
    return repository;
  };

  router.get("/me/certificates", auth, async (req, res, next) => {
    try {
      res.json({ data: await repo().list(req.auth!.userId) });
    } catch (error) { next(error); }
  });

  router.post("/me/certificates", auth, async (req, res, next) => {
    try {
      const input = createSchema.parse(req.body);
      res.status(201).json({
        data: await repo().create(req.auth!.userId, input)
      });
    } catch (error) { next(error); }
  });

  router.patch("/me/certificates/:id", auth, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      const patch = patchSchema.parse(req.body);
      res.json({ data: await repo().update(req.auth!.userId, id, patch) });
    } catch (error) { next(error); }
  });

  router.delete("/me/certificates/:id", auth, async (req, res, next) => {
    try {
      const { id } = idParams.parse(req.params);
      res.json({ data: await repo().remove(req.auth!.userId, id) });
    } catch (error) { next(error); }
  });

  return router;
}
