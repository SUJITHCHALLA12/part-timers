import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { requestId?: string } }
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
