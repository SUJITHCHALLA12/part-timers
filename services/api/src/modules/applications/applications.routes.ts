import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import type { ApplicationsRepository } from "./applications.repository";

const jobParams = z.object({ jobId: z.string().uuid() });
const applicationParams = z.object({ applicationId: z.string().uuid() });
const employerActionSchema = z.object({
  status: z.enum(["shortlisted", "offered", "rejected"])
}).strict();
const outcomeSchema = z.object({
  outcome: z.enum(["completed", "no_show"])
}).strict();
const ratingSchema = z.object({
  score: z.number().int().min(1).max(5),
  comment: z.string().trim().max(280).optional()
}).strict();

export function applicationsRouter(
  repository: ApplicationsRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const workerOnly = [requireAuth(jwtSecret), requireRole("worker")];
  const employerOnly = [requireAuth(jwtSecret), requireRole("employer")];

  router.get("/jobs/:jobId/applications", ...employerOnly, async (req, res, next) => {
    try {
      const { jobId } = jobParams.parse(req.params);
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const applications = await repository.listForJob(jobId, req.auth!.userId);
      res.json({ data: applications });
    } catch (error) {
      next(error);
    }
  });

  router.patch("/applications/:applicationId/status", ...employerOnly, async (req, res, next) => {
    try {
      const { applicationId } = applicationParams.parse(req.params);
      const { status } = employerActionSchema.parse(req.body);
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const application = await repository.updateForEmployer(
        applicationId,
        req.auth!.userId,
        status
      );
      res.json({ data: application });
    } catch (error) {
      next(error);
    }
  });

  // The worker answers an offer; accepting is the only path to 'hired'
  // and therefore the only path to contact details being revealed.
  for (const [path, accept] of [["accept", true], ["decline", false]] as const) {
    router.post(`/applications/:applicationId/offer/${path}`, ...workerOnly, async (req, res, next) => {
      try {
        const { applicationId } = applicationParams.parse(req.params);
        if (!repository) {
          throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
        }
        const application = await repository.respondToOffer(
          applicationId,
          req.auth!.userId,
          accept
        );
        res.json({ data: application });
      } catch (error) {
        next(error);
      }
    });
  }

  router.get("/applications/:applicationId/contact", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { applicationId } = applicationParams.parse(req.params);
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const contact = await repository.getHiredContact(applicationId, req.auth!.userId);
      res.json({ data: contact });
    } catch (error) {
      next(error);
    }
  });

  // Close out a hire: either party confirms completion, the employer
  // alone can mark a no-show. Only completed work can be rated.
  router.post("/applications/:applicationId/outcome", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { applicationId } = applicationParams.parse(req.params);
      const { outcome } = outcomeSchema.parse(req.body);
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const application = await repository.recordOutcome(applicationId, req.auth!.userId, outcome);
      res.json({ data: application });
    } catch (error) {
      next(error);
    }
  });

  router.post("/applications/:applicationId/rating", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { applicationId } = applicationParams.parse(req.params);
      const { score, comment } = ratingSchema.parse(req.body);
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const rating = await repository.rate(
        applicationId, req.auth!.userId, score, comment?.trim() ? comment.trim() : null
      );
      res.status(201).json({ data: rating });
    } catch (error) {
      next(error);
    }
  });

  router.get("/applications/:applicationId/ratings", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { applicationId } = applicationParams.parse(req.params);
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const ratings = await repository.listRatings(applicationId, req.auth!.userId);
      res.json({ data: ratings });
    } catch (error) {
      next(error);
    }
  });

  router.get("/applications/me", ...workerOnly, async (req, res, next) => {
    try {
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const applications = await repository.listForWorker(req.auth!.userId);
      res.json({ data: applications });
    } catch (error) {
      next(error);
    }
  });

  router.post("/jobs/:jobId/applications", ...workerOnly, async (req, res, next) => {
    try {
      const { jobId } = jobParams.parse(req.params);
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const application = await repository.apply(jobId, req.auth!.userId);
      res.status(201).json({ data: application });
    } catch (error) {
      next(error);
    }
  });

  router.post("/applications/:applicationId/withdraw", ...workerOnly, async (req, res, next) => {
    try {
      const { applicationId } = applicationParams.parse(req.params);
      if (!repository) {
        throw new ApiError(503, "APPLICATIONS_UNAVAILABLE", "Applications are temporarily unavailable");
      }
      const application = await repository.withdraw(applicationId, req.auth!.userId);
      res.json({ data: application });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
