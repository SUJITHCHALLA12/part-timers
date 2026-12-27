
# VPN blocker (soft, location-only)

Like streaming apps, but honest: VPN detection is probabilistic, never proof.
Browsing/search is never blocked. Location-sensitive actions (post a job,
apply, nearby ranking) get a turn-off prompt + retry when score >= 70,
a warning at 40-69, manual-area appeal always available.

## Signals (scored in services/api/src/modules/location/location.ts)
- Android active network TRANSPORT_VPN (client, strongest) +70
- IP provider isVpn +70 / isProxy +50 / isDatacenter +40
- ASN/org datacenter/VPN keywords +30
- Timezone vs IP geo mismatch +20; non-IN IP + Asia/Kolkata tz +20
- GPS vs IP geo >500km +40, >150km +20 (GPS only with permission)

## Provider (OWNER DECISION)
No paid key hardcoded. Set IP_INTEL_URL (template with {ip}) +
IP_INTEL_API_KEY in env; unset = signals-only, fail-open. Candidates to
evaluate on price/India accuracy: IPinfo, ipapi, IP2Location, MaxMind.
Free tiers rate-limit; cache is 1h in-memory per instance.
Set TRUST_PROXY=true only behind a known proxy (Vercel) so req.ip is real;
spoofed X-Forwarded-For is a risk if set wrongly.

## Privacy / false positives
Store decision+reasons only, not raw GPS/IP history. Corporate VPNs, Jio/
carrier NAT, travellers, and IP-geo errors will false-positive: manual area
+ retry must always work, support can override. Original location is only
available after VPN is off (then IP/GPS agree) — we cannot see through a VPN.

## Android native snippet (add when android/ lands in repo)
```kotlin
// MainActivity: MethodChannel "part_timers/vpn", method vpnTransportActive
val cm = getSystemService(ConnectivityManager::class.java)
val caps = cm.getNetworkCapabilities(cm.activeNetwork)
val vpn = caps?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true
```
Web: timezone/language + server IP only (no reliable WebRTC leak reliance).
