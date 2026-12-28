import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import type { EmployerJobsRepository } from "./jobs.repository";

const createJobSchema = z.object({
  title: z.string().trim().min(3).max(120),
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().max(4000).default(""),
  pay_amount_paise: z.number().int().min(1).max(100_000_000),
  pay_period: z.enum(["hour", "day", "shift", "month"]),
  area: z.string().trim().min(1).max(80),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  starts_at: z.string().datetime({ offset: true }).optional(),
  ends_at: z.string().datetime({ offset: true }).optional(),
  headcount: z.number().int().min(1).max(100).default(1)
}).strict().refine((input) => input.lat !== 0 || input.lng !== 0, {
  message: "Location cannot be unset"
}).refine((input) => {
  if (!input.starts_at || !input.ends_at) return true;
  return Date.parse(input.ends_at) >= Date.parse(input.starts_at);
}, {
  message: "ends_at must be on or after starts_at"
});

const jobParams = z.object({ jobId: z.string().uuid() });
const closeJobSchema = z.object({ status: z.literal("closed") }).strict();

export function employerJobsRouter(
  repository: EmployerJobsRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  router.get("/employer/jobs", requireAuth(jwtSecret), requireRole("employer"), async (req, res, next) => {
    try {
      if (!repository) {
        throw new ApiError(503, "JOBS_UNAVAILABLE", "Jobs are temporarily unavailable");
      }
      res.json({ data: await repository.listForEmployer(req.auth!.userId) });
    } catch (error) {
      next(error);
    }
  });
  router.post("/jobs", requireAuth(jwtSecret), requireRole("employer"), async (req, res, next) => {
    try {
      const input = createJobSchema.parse(req.body);
      if (!repository) {
        throw new ApiError(503, "JOBS_UNAVAILABLE", "Jobs are temporarily unavailable");
      }
      const job = await repository.createJob(req.auth!.userId, input);
      res.status(201).json({ data: job });
    } catch (error) {
      next(error);
    }
  });
  router.patch("/jobs/:jobId/status", requireAuth(jwtSecret), requireRole("employer"), async (req, res, next) => {
    try {
      const { jobId } = jobParams.parse(req.params);
      closeJobSchema.parse(req.body);
      if (!repository) {
        throw new ApiError(503, "JOBS_UNAVAILABLE", "Jobs are temporarily unavailable");
      }
      res.json({ data: await repository.closeJob(jobId, req.auth!.userId) });
    } catch (error) {
      next(error);
    }
  });
  return router;
}
