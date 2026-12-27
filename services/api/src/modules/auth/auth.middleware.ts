import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../../errors";
import type { Role } from "./auth.repository";
import { verifyAccessToken } from "./tokens";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: { userId: string; role: Role };
    }
  }
}

export function requireAuth(jwtSecret: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.header("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const claims = token ? verifyAccessToken(token, jwtSecret) : null;
    if (!claims) {
      next(new ApiError(401, "UNAUTHORISED", "Sign in to continue"));
      return;
    }
    req.auth = { userId: claims.sub, role: claims.role };
    next();
  };
}

/** Role check; "both" satisfies worker and employer requirements. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const role = req.auth?.role;
    if (!role || !(roles.includes(role) || role === "both")) {
      next(new ApiError(403, "FORBIDDEN", "You do not have access to this"));
      return;
    }
    next();
  };
}
