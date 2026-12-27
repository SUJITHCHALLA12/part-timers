
import request from "supertest";
import { createApp } from "../src/app";
import { assess } from "../src/modules/location/location";
const config = { nodeEnv: "test" as const, port: 3000, corsOrigins: [] };
const vpn = { async lookup() { return { country: "NL", city: "Amsterdam", lat: 52.37, lng: 4.9, org: "Mullvad VPN", timezone: "Europe/Amsterdam", isVpn: true }; } };
describe("vpn location check", () => {
  it("blocks location actions on VPN flag + tz/gps mismatch", async () => {
    const res = await request(createApp(config, undefined, { ipIntelProvider: vpn }))
      .post("/api/v1/location/check").send({ lat: 14.91, lng: 78.01, timezone: "Asia/Kolkata" });
    expect(res.status).toBe(200);
    expect(res.body.data.decision).toBe("block_location_actions");
    expect(res.body.data.manual_area_allowed ?? res.body.data.manualAreaAllowed).toBe(true);
    expect(res.body.data.message).toMatch(/turn it off/i);
  });
  it("allows clean Indian IP, browsing never blocked", () => {
    expect(assess({ country: "IN", timezone: "Asia/Kolkata", org: "Jio" }, { timezone: "Asia/Kolkata" }).decision).toBe("allow");
  });
  it("weak signal alone only warns, provider absent fails open", async () => {
    expect(assess({ isDatacenter: true }, {}).decision).toBe("warn");
    const res = await request(createApp(config)).post("/api/v1/location/check").send({});
    expect(res.body.data.decision).toBe("allow");
  });
  it("rejects the unset zero coordinate", async () => {
    const res = await request(createApp(config)).post("/api/v1/location/check").send({ lat: 0, lng: 0 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
  it("android vpn transport blocks", () => {
    expect(assess(null, { vpnTransport: true }).decision).toBe("block_location_actions");
  });
});
