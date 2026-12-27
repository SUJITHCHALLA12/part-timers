import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

function isRequestBodyError(err: unknown, type: string): boolean {
  return typeof err === "object" && err !== null && "type" in err &&
    (err as { type?: unknown }).type === type;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: "VALIDATION_ERROR", message: err.issues[0]?.message ?? "Invalid input" } });
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }

  // express.json() errors carry stable parser types. Map only known client
  // errors and keep their internal messages out of the public response.
  if (isRequestBodyError(err, "entity.parse.failed")) {
    res.status(400).json({ error: { code: "MALFORMED_JSON", message: "Request body must be valid JSON" } });
    return;
  }
  if (isRequestBodyError(err, "entity.too.large")) {
    res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" } });
    return;
  }

  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
}
