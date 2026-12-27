import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth, requireRole } from "../auth/auth.middleware";
import type { ApplicationsRepository } from "./applications.repository";

const jobParams = z.object({ jobId: z.string().uuid() });
const applicationParams = z.object({ applicationId: z.string().uuid() });

export function applicationsRouter(
  repository: ApplicationsRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const workerOnly = [requireAuth(jwtSecret), requireRole("worker")];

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
