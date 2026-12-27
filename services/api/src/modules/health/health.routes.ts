import { Router } from "express";
import { checkDatabase } from "../../db";
import type { Config } from "../../config";

export function healthRouter(config: Config): Router {
  const router = Router();
  router.get("/health", async (_req, res) => {
    const database = await checkDatabase(config.databaseUrl);
    const ok = database === "ok";
    res.status(ok ? 200 : 503).json({
      status: ok ? "ok" : "degraded",
      database,
      version: "v1"
    });
  });
  return router;
}
