import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import type { JobsRepository } from "./jobs.repository";

// Query numbers arrive as strings. Parse them strictly: an empty or
// repeated parameter, or junk like "10abc", is a validation error
// rather than silently coercing to 0 or NaN.
const queryNumber = () => z.string().trim()
  .regex(/^-?\d+(\.\d+)?$/, "must be a number")
  .transform(Number);

// Guest job search filters. Unknown parameters are rejected (strict),
// pay bounds are integer paise matching the create-job cap, and
// distance search stays on the coarse snapped grid in the repository:
// lat/lng only ever produce a radius check and a 500 m distance band,
// never an exact job location.
const querySchema = z.object({
  lat: queryNumber().pipe(z.number().min(-90).max(90)).optional(),
  lng: queryNumber().pipe(z.number().min(-180).max(180)).optional(),
  radius_m: queryNumber().pipe(z.number().int().min(1000).max(50000)).default(10000),
  category: z.string().trim().min(1).max(60).optional(),
  area: z.string().trim().min(1).max(80).optional(),
  q: z.string().trim().min(1).max(80).optional(),
  pay_period: z.enum(["hour", "day", "shift", "month"]).optional(),
  min_pay_paise: queryNumber().pipe(z.number().int().min(0).max(100_000_000)).optional(),
  max_pay_paise: queryNumber().pipe(z.number().int().min(0).max(100_000_000)).optional(),
  limit: queryNumber().pipe(z.number().int().min(1).max(50)).default(20),
  cursor: z.string().min(1).max(512).optional()
}).strict().refine((v) => (v.lat === undefined) === (v.lng === undefined), {
  message: "lat and lng must be provided together"
}).refine((v) => v.lat === undefined || v.lat !== 0 || v.lng !== 0, {
  message: "lat and lng cannot both be zero"
}).refine((v) => v.min_pay_paise === undefined || v.max_pay_paise === undefined ||
    v.min_pay_paise <= v.max_pay_paise, {
  message: "min_pay_paise must not exceed max_pay_paise"
});

export const slugify = (value: string): string =>
  value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const xmlEscape = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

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
        category: query.category, area: query.area, q: query.q,
        payPeriod: query.pay_period,
        minPayPaise: query.min_pay_paise, maxPayPaise: query.max_pay_paise,
        limit: query.limit, cursor: query.cursor
      });
      res.json({ data: jobs, next_cursor: nextCursor });
    } catch (err) { next(err); }
  });
  router.get("/jobs/:id", async (req, res, next) => {
    try {
      if (!repository) throw new ApiError(503, "DATABASE_UNAVAILABLE", "Jobs are temporarily unavailable");
      if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
      const job = await repository.getGuestJob(req.params.id);
      if (!job) throw new ApiError(404, "JOB_NOT_FOUND", "Job not found");
      res.json({ data: job });
    } catch (err) { next(err); }
  });
  // Sitemap from real inventory only: static pages plus area/category/job
  // pages that currently have open jobs. No doorway pages for empty combos.
  router.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const origin = (process.env.SITE_URL || "https://part-timers.vercel.app").replace(/\/$/, "");
      const paths = ["/", "/safety", "/terms", "/privacy", "/help"];
      if (repository) {
        const meta = await repository.jobsMeta();
        for (const { area } of meta.areas) paths.push(`/jobs/${slugify(area)}`);
        for (const { area, category } of meta.area_categories) {
          paths.push(`/jobs/${slugify(area)}/${slugify(category)}`);
        }
        const { jobs } = await repository.listGuestJobs({ radiusM: 10000, limit: 50 });
        for (const job of jobs) paths.push(`/job/${job.id}`);
      }
      const urls = [...new Set(paths)].map((path) =>
        `  <url><loc>${xmlEscape(origin + path)}</loc></url>`).join("\n");
      res.type("application/xml").send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
    } catch (err) { next(err); }
  });
  return router;
}
