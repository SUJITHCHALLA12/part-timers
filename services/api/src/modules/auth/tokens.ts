import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import type { AuthUser, Role } from "./auth.repository";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 30;

export interface AccessTokenClaims {
  sub: string;
  role: Role;
  type: "access";
}

export function signAccessToken(user: AuthUser, secret: string): string {
  return jwt.sign(
    { sub: user.id, role: user.role, type: "access" },
    secret,
    { expiresIn: ACCESS_TOKEN_TTL_SECONDS }
  );
}

export function verifyAccessToken(token: string, secret: string): AccessTokenClaims | null {
  try {
    const decoded = jwt.verify(token, secret) as jwt.JwtPayload;
    if (decoded.type !== "access" || typeof decoded.sub !== "string") return null;
    if (decoded.role !== "worker" && decoded.role !== "employer" && decoded.role !== "both") return null;
    return { sub: decoded.sub, role: decoded.role, type: "access" };
  } catch {
    return null;
  }
}

export function newRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Keyed hash so stored values cannot be brute-forced offline per phone. */
export function hashWithSecret(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function hashesEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}
