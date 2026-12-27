
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { ApiError } from "../../errors";
import { assess, NullIpIntelProvider, type IpIntelProvider } from "./location";

const body = z.object({
  lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(),
  timezone: z.string().max(60).optional(), language: z.string().max(20).optional(),
  vpn_transport: z.boolean().optional(), manual_area: z.string().trim().min(1).max(80).optional()
}).refine(v => (v.lat === undefined) === (v.lng === undefined), { message: "lat and lng together" })
  .refine(v => v.lat === undefined || v.lat !== 0 || v.lng !== 0, { message: "lat and lng cannot both be zero" });

async function run(provider: IpIntelProvider, req: { ip?: string }, input: z.infer<typeof body>) {
  const intel = await provider.lookup(req.ip ?? "");
  return assess(intel, { lat: input.lat, lng: input.lng, timezone: input.timezone,
    language: input.language, vpnTransport: input.vpn_transport, manualArea: input.manual_area });
}
export function locationRouter(provider: IpIntelProvider = new NullIpIntelProvider()): Router {
  const r = Router();
  r.post("/location/check", async (req, res, next) => {
    try { res.json({ data: await run(provider, req, body.parse(req.body ?? {})) }); }
    catch (e) { next(e); }
  });
  return r;
}
/** Soft block for location-sensitive writes only (post/apply). Never mount on browsing. */
export function requireTrustedLocation(provider: IpIntelProvider = new NullIpIntelProvider()): RequestHandler {
  return async (req, _res, next) => {
    try {
      const input = body.parse((req.body as { location?: unknown } | undefined)?.location ?? {});
      if (input.manual_area) return next(); // appeal path: manual area always allowed
      const a = await run(provider, req, input);
      if (a.decision === "block_location_actions")
        return next(new ApiError(403, "VPN_DETECTED", a.message));
      next();
    } catch (e) { next(e); }
  };
}
