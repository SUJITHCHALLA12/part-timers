import cors from "cors";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { Config } from "./config";
import { getPool } from "./db";
import { ApiError, errorHandler } from "./errors";
import { requestContext } from "./middleware";
import { healthRouter } from "./modules/health/health.routes";
import { PgJobsRepository, type JobsRepository } from "./modules/jobs/jobs.repository";
import { jobsRouter } from "./modules/jobs/jobs.routes";

export function createApp(config: Config, jobsRepository?: JobsRepository): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false
  }));
  app.use(express.json({ limit: "20kb" }));
  app.use(requestContext);
  app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));

  const repository = jobsRepository ?? (config.databaseUrl
    ? new PgJobsRepository(getPool(config.databaseUrl))
    : undefined);
  app.use("/api/v1", healthRouter(config));
  app.use("/api/v1", jobsRouter(repository));
  app.use((_req, _res, next) => next(new ApiError(404, "NOT_FOUND", "Route not found")));
  app.use(errorHandler);
  return app;
}
