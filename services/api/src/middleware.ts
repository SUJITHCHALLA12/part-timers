import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { requestId?: string } }
}

// The hosting rewrite carries the original path in an internal
// `__path` query parameter. It must never reach route validation:
// strict query schemas would reject it as an unrecognized key. The
// serverless entry restores the path, but a parsed-URL cache from
// before that rewrite can still hold the parameter, so clear the
// cache and strip the parameter from the current URL as well.
export function stripInternalRewriteParam(
  req: Request, _res: Response, next: NextFunction
): void {
  delete (req as unknown as { _parsedUrl?: unknown })._parsedUrl;
  // Express parses req.query before user middleware runs, so the
  // parameter can already be present there even after the URL is fixed.
  if (req.query && "__path" in req.query) {
    delete (req.query as Record<string, unknown>).__path;
  }
  if (!req.url.startsWith("/")) { next(); return; }
  const url = new URL(req.url, "http://localhost");
  if (url.searchParams.has("__path")) {
    url.searchParams.delete("__path");
    const query = url.searchParams.toString();
    req.url = `${url.pathname}${query ? `?${query}` : ""}`;
    req.originalUrl = req.url;
    delete (req as unknown as { _parsedUrl?: unknown })._parsedUrl;
  }
  next();
}

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header("x-request-id");
  req.requestId = incoming && /^[A-Za-z0-9-]{1,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader("x-request-id", req.requestId);
  const started = Date.now();
  res.on("finish", () => {
    // Structured log: no query string, body, phone, OTP or other PII.
    console.log(JSON.stringify({
      level: "info", request_id: req.requestId, method: req.method,
      path: req.originalUrl.split("?")[0], status: res.statusCode, duration_ms: Date.now() - started
    }));
  });
  next();
}
