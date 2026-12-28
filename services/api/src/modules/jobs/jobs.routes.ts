import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import type { JobsRepository } from "./jobs.repository";

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radius_m: z.coerce.number().int().min(1000).max(50000).default(10000),
  category: z.string().trim().min(1).max(60).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(512).optional()
}).refine((v) => (v.lat === undefined) === (v.lng === undefined), {
  message: "lat and lng must be provided together"
}).refine((v) => v.lat === undefined || v.lat !== 0 || v.lng !== 0, {
  message: "lat and lng cannot both be zero"
});

export function jobsRouter(repository?: JobsRepository): Router {
  const router = Router();
  router.get("/jobs/meta", async (_req, res, next) => {
    try {
      if (!repository) throw new ApiError(503, "DATABASE_UNAVAILABLE", "Jobs are temporarily unavailable");
      res.json({ data: await repository.jobsMeta() });
    } catch (err) { next(err); }
  });
  router.get("/jobs", async (req, res, next) => {
    try {
      const query = querySchema.parse(req.query);
      if (!repository) throw new ApiError(503, "DATABASE_UNAVAILABLE", "Jobs are temporarily unavailable");
      const { jobs, nextCursor } = await repository.listGuestJobs({
        lat: query.lat, lng: query.lng, radiusM: query.radius_m,
        category: query.category, q: query.q, limit: query.limit, cursor: query.cursor
      });
      res.json({ data: jobs, next_cursor: nextCursor });
    } catch (err) { next(err); }
  });
  return router;
}
