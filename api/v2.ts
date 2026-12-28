// Vercel serverless entry point for the v2 API (/api/v1/*).
// Legacy /api/* routes keep going to api/index.js unchanged.
//
// vercel.json rewrites /api/v1/<path> to /api/v2?__path=<path>, so the
// original path is restored here before Express sees the request; the
// v2 app mounts everything under /api/v1.
import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "../services/api/src/app";
import { loadConfig } from "../services/api/src/config";

// Created once per warm instance; the pg pool inside is reused with it.
const app = createApp(loadConfig());

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.searchParams.get("__path");
  if (path !== null) {
    url.searchParams.delete("__path");
    const query = url.searchParams.toString();
    req.url = `/api/v1/${path}${query ? `?${query}` : ""}`;
  }
  app(req, res);
}
