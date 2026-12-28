import { Router } from "express";
import { checkDatabase } from "../../db";
import type { Config } from "../../config";

export function healthRouter(config: Config): Router {
  const router = Router();
  router.get("/health", async (_req, res) => {
    // Reports which database is serving: "primary", "fallback",
    // "not_configured" or "unavailable". Never includes connection
    // details.
    const database = await checkDatabase(config.databaseUrl, config.databaseUrlFallback);
    const ok = database === "primary" || database === "fallback";
    res.status(ok ? 200 : 503).json({
      status: ok ? "ok" : "degraded",
      database,
      version: "v1"
    });
  });
  return router;
}
