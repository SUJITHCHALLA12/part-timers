import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { requireAuth } from "../auth/auth.middleware";
import type { SavedJobsRepository } from "./saved-jobs.repository";

const jobParams = z.object({ jobId: z.string().uuid() });

export function savedJobsRouter(
  repository: SavedJobsRepository | undefined,
  jwtSecret: string
): Router {
  const router = Router();
  const unavailable = () =>
    new ApiError(503, "SAVED_JOBS_UNAVAILABLE", "Saved jobs are temporarily unavailable");

  router.post("/jobs/:jobId/save", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { jobId } = jobParams.parse(req.params);
      if (!repository) throw unavailable();
      res.json({ data: await repository.save(req.auth!.userId, jobId) });
    } catch (error) { next(error); }
  });

  router.delete("/jobs/:jobId/save", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      const { jobId } = jobParams.parse(req.params);
      if (!repository) throw unavailable();
      res.json({ data: await repository.unsave(req.auth!.userId, jobId) });
    } catch (error) { next(error); }
  });

  router.get("/me/saved-jobs", requireAuth(jwtSecret), async (req, res, next) => {
    try {
      if (!repository) throw unavailable();
      res.json({ data: await repository.list(req.auth!.userId) });
    } catch (error) { next(error); }
  });

  return router;
}
