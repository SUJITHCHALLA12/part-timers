import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import { PAY_TIMINGS, type EmployerJobsRepository } from "./jobs.repository";
import { assertNoContactDetails } from "./contact-filter";

// Daily shift window as local wall-clock time, "HH:MM" 24-hour.
// An end earlier than the start means the shift ends the next day
// (night shift); equal start/end is not a shift.
const shiftTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, {
  message: "Shift time must be HH:MM (24-hour)"
});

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
  // Job post v2: shift time and pay timing are mandatory on every
  // new post (docs/profile-data-design.md). Existing posts keep
  // nulls until edited; see editJobSchema.
  shift_start_time: shiftTime,
  shift_end_time: shiftTime,
  pay_timing: z.enum(PAY_TIMINGS),
  headcount: z.number().int().min(1).max(100).default(1)
}).strict().refine((input) => input.shift_start_time !== input.shift_end_time, {
  message: "shift_end_time must differ from shift_start_time"
}).refine((input) => input.lat !== 0 || input.lng !== 0, {
  message: "Location cannot be unset"
}).refine((input) => {
  if (!input.starts_at || !input.ends_at) return true;
  return Date.parse(input.ends_at) >= Date.parse(input.starts_at);
}, {
  message: "ends_at must be on or after starts_at"
});

const jobParams = z.object({ jobId: z.string().uuid() });
const closeJobSchema = z.object({ status: z.literal("closed") }).strict();
const editJobSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(4000).optional(),
  pay_amount_paise: z.number().int().min(1).max(100_000_000).optional(),
  pay_period: z.enum(["hour", "day", "shift", "month"]).optional(),
  area: z.string().trim().min(1).max(80).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  starts_at: z.string().datetime({ offset: true }).optional(),
  ends_at: z.string().datetime({ offset: true }).optional(),
  // Legacy posts (created before job post v2) are grandfathered: an
  // edit may omit these and keep the stored nulls, so fixing a typo
  // is never blocked. Clients should prompt for them on edit, and
  // supplying one shift bound requires the other.
  shift_start_time: shiftTime.optional(),
  shift_end_time: shiftTime.optional(),
  pay_timing: z.enum(PAY_TIMINGS).optional(),
  headcount: z.number().int().min(1).max(100).optional()
}).strict()
  .refine((input) => (input.shift_start_time === undefined) ===
      (input.shift_end_time === undefined), {
    message: "shift_start_time and shift_end_time must be sent together"
  })
  .refine((input) => input.shift_start_time === undefined ||
      input.shift_start_time !== input.shift_end_time, {
    message: "shift_end_time must differ from shift_start_time"
  })
  .refine((input) => Object.keys(input).length > 0, { message: "Nothing to update" })
  .refine((input) => (input.lat === undefined) === (input.lng === undefined), {
    message: "lat and lng must be sent together"
  })
  .refine((input) => input.lat === undefined || input.lat !== 0 || input.lng !== 0, {
    message: "Location cannot be unset"
  });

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
      assertNoContactDetails(input.title, input.description);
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
  router.patch("/jobs/:jobId", requireAuth(jwtSecret), requireRole("employer"), async (req, res, next) => {
    try {
      const { jobId } = jobParams.parse(req.params);
      const input = editJobSchema.parse(req.body);
      assertNoContactDetails(input.title, input.description);
      if (!repository) {
        throw new ApiError(503, "JOBS_UNAVAILABLE", "Jobs are temporarily unavailable");
      }
      res.json({ data: await repository.editJob(jobId, req.auth!.userId, input) });
    } catch (error) {
      next(error);
    }
  });
  router.post("/jobs/:jobId/repost", requireAuth(jwtSecret), requireRole("employer"), async (req, res, next) => {
    try {
      const { jobId } = jobParams.parse(req.params);
      if (!repository) {
        throw new ApiError(503, "JOBS_UNAVAILABLE", "Jobs are temporarily unavailable");
      }
      res.status(201).json({ data: await repository.repostJob(jobId, req.auth!.userId) });
    } catch (error) {
      next(error);
    }
  });
  return router;
}
