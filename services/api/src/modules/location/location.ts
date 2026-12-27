
export interface IpIntel { country?: string; region?: string; city?: string; lat?: number; lng?: number;
  asn?: string; org?: string; timezone?: string; isVpn?: boolean; isProxy?: boolean; isDatacenter?: boolean; }
export interface IpIntelProvider { lookup(ip: string): Promise<IpIntel | null>; }
export class NullIpIntelProvider implements IpIntelProvider { async lookup() { return null; } }

/** Pluggable HTTP provider. URL template contains {ip}; key sent as Bearer.
 *  Response fields are normalised from common provider shapes. No key in code.
 *  Fail-open: any error returns null (never block on provider outage). */
export class HttpIpIntelProvider implements IpIntelProvider {
  private cache = new Map<string, { at: number; v: IpIntel | null }>();
  constructor(private urlTemplate: string, private apiKey?: string, private ttlMs = 3_600_000) {}
  async lookup(ip: string): Promise<IpIntel | null> {
    if (!ip || ip === "::1" || ip.startsWith("127.") || ip.startsWith("10.") || ip.startsWith("192.168.")) return null;
    const hit = this.cache.get(ip);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.v;
    try {
      const res = await fetch(this.urlTemplate.replace("{ip}", encodeURIComponent(ip)), {
        headers: this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {},
        signal: AbortSignal.timeout(2500)
      });
      if (!res.ok) throw new Error(String(res.status));
      const d = await res.json() as Record<string, unknown> & { timezone?: {id?:string}; security?: Record<string,unknown> };
      const v: IpIntel = {
        country: str(d.country_code ?? d.countryCode ?? d.country),
        region: str(d.region ?? d.regionName), city: str(d.city),
        lat: num(d.latitude ?? d.lat), lng: num(d.longitude ?? d.lon ?? d.lng),
        asn: str(d.asn ?? d.as), org: str(d.org ?? d.isp ?? d.organization),
        timezone: typeof d.timezone === 'string' ? d.timezone : d.timezone?.id,
        isVpn: bool(d.is_vpn ?? d.vpn ?? d.security?.vpn),
        isProxy: bool(d.is_proxy ?? d.proxy ?? d.security?.proxy),
        isDatacenter: bool(d.is_datacenter ?? d.hosting ?? d.security?.hosting)
      };
      this.cache.set(ip, { at: Date.now(), v }); return v;
    } catch { this.cache.set(ip, { at: Date.now(), v: null }); return null; }
  }
}
const str = (v: unknown) => typeof v === 'string' ? v : undefined;
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : undefined;
const bool = (v: unknown) => typeof v === "boolean" ? v : undefined;

export interface LocationSignals { lat?: number; lng?: number; timezone?: string; language?: string;
  vpnTransport?: boolean; manualArea?: string; }
export type Decision = "allow" | "warn" | "block_location_actions";
export interface Assessment { decision: Decision; score: number; reasons: string[];
  ipGeo: { country?: string; region?: string; city?: string } | null;
  manualAreaAllowed: true; message: string; }

const DC = /\b(amazon|aws|google cloud|microsoft azure|digitalocean|linode|vultr|ovh|hetzner|hosting|datacenter|data center|vpn|proxy|mullvad|nord|expressvpn|surfshark|proton)\b/i;
export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = (d: number) => d * Math.PI / 180, R = 6371;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Honest scoring: no single weak signal blocks. Browsing is never blocked;
 *  block applies only to location-sensitive actions (post/apply/nearby). */
export function assess(intel: IpIntel | null, s: LocationSignals): Assessment {
  let score = 0; const reasons: string[] = [];
  if (s.vpnTransport) { score += 70; reasons.push("VPN_TRANSPORT_ACTIVE"); }
  if (intel?.isVpn) { score += 70; reasons.push("IP_FLAGGED_VPN"); }
  if (intel?.isProxy) { score += 50; reasons.push("IP_FLAGGED_PROXY"); }
  if (intel?.isDatacenter) { score += 40; reasons.push("IP_DATACENTER"); }
  if (intel?.org && DC.test(intel.org)) { score += 30; reasons.push("ASN_DATACENTER_OR_VPN_ORG"); }
  if (intel?.timezone && s.timezone && intel.timezone !== s.timezone) { score += 20; reasons.push("TIMEZONE_MISMATCH"); }
  if (intel?.country && intel.country !== "IN" && s.timezone === "Asia/Kolkata") { score += 20; reasons.push("IP_COUNTRY_TZ_MISMATCH"); }
  if (intel?.lat !== undefined && intel?.lng !== undefined && s.lat !== undefined && s.lng !== undefined) {
    const km = haversineKm(intel.lat, intel.lng, s.lat, s.lng);
    if (km > 500) { score += 40; reasons.push("GPS_IP_DISTANCE_GT_500KM"); }
    else if (km > 150) { score += 20; reasons.push("GPS_IP_DISTANCE_GT_150KM"); }
  }
  score = Math.min(score, 100);
  const decision: Decision = score >= 70 ? "block_location_actions" : score >= 40 ? "warn" : "allow";
  return { decision, score, reasons,
    ipGeo: intel ? { country: intel.country, region: intel.region, city: intel.city } : null,
    manualAreaAllowed: true,
    message: decision === "block_location_actions"
      ? "VPN or proxy detected. Please turn it off and retry so we can use your original location. You can still browse, or choose your area manually."
      : decision === "warn" ? "Your network location looks unusual. Turn off VPN for accurate nearby jobs, or choose your area manually."
      : "Location check passed." };
}
