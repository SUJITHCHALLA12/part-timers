import request from "supertest";
import { createApp } from "../src/app";
import { loadConfig, type Config } from "../src/config";
import { MemoryAuthRepository } from "../src/modules/auth/auth.repository";
import { AuthService } from "../src/modules/auth/auth.service";
import { normalizeIndianMobile } from "../src/modules/auth/phone";
import type { OtpSender } from "../src/modules/auth/sender";

const SECRET = "test-secret-at-least-32-characters-long";
const PHONE = "9876543210";

class FakeSender implements OtpSender {
  sent: Array<{ phone: string; code: string }> = [];
  async send(phone: string, code: string): Promise<void> {
    this.sent.push({ phone, code });
  }
}

function setup(overrides: Partial<Config> = {}, sender: OtpSender | null = new FakeSender()) {
  const repository = new MemoryAuthRepository();
  const config: Config = {
    nodeEnv: "test", port: 3000, corsOrigins: [], jwtSecret: SECRET, ...overrides
  };
  const app = createApp(config, undefined, { authRepository: repository, otpSender: sender });
  return { app, repository, sender: sender as FakeSender, config };
}

async function signIn(app: ReturnType<typeof setup>["app"], sender: FakeSender) {
  const req = await request(app).post("/api/v1/auth/otp/request").send({ phone: PHONE });
  expect(req.status).toBe(202);
  const code = sender.sent[sender.sent.length - 1].code;
  const verify = await request(app).post("/api/v1/auth/otp/verify").send({ phone: PHONE, code });
  expect(verify.status).toBe(200);
  return verify;
}

describe("phone normalisation", () => {
  it("accepts Indian mobile formats and rejects others", () => {
    expect(normalizeIndianMobile("9876543210")).toBe("+919876543210");
    expect(normalizeIndianMobile("+91 98765 43210")).toBe("+919876543210");
    expect(normalizeIndianMobile("09876543210")).toBe("+919876543210");
    expect(normalizeIndianMobile("919876543210")).toBe("+919876543210");
    expect(normalizeIndianMobile("1234567890")).toBeNull();
    expect(normalizeIndianMobile("+14155552671")).toBeNull();
    expect(normalizeIndianMobile("98765")).toBeNull();
  });
});

describe("phase 2 auth", () => {
  it("request + verify happy path creates user, returns tokens, no phone in responses", async () => {
    const { app, sender } = setup();
    const verify = await signIn(app, sender);
    expect(verify.body.access_token).toBeTruthy();
    expect(verify.body.refresh_token).toBeTruthy();
    expect(verify.body.user.role).toBe("worker");
    expect(JSON.stringify(verify.body)).not.toContain(PHONE);
    expect(JSON.stringify(verify.body)).not.toContain("+91");

    const me = await request(app).get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${verify.body.access_token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(verify.body.user.id);
    expect(JSON.stringify(me.body)).not.toContain(PHONE);
  });

  it("otp request response is generic and does not reveal registration", async () => {
    const { app, sender } = setup();
    const first = await request(app).post("/api/v1/auth/otp/request").send({ phone: PHONE });
    expect(first.status).toBe(202);
    expect(JSON.stringify(first.body)).not.toContain(sender.sent[0].code);
    expect(JSON.stringify(first.body)).not.toContain(PHONE);
  });

  it("wrong, reused and expired codes are rejected; attempts are capped", async () => {
    const { app, sender, repository } = setup();
    await request(app).post("/api/v1/auth/otp/request").send({ phone: PHONE });
    const code = sender.sent[0].code;
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      const res = await request(app).post("/api/v1/auth/otp/verify")
        .send({ phone: PHONE, code: wrong });
      expect(res.status).toBe(401);
    }
    // Even the right code is refused once attempts are exhausted.
    const locked = await request(app).post("/api/v1/auth/otp/verify")
      .send({ phone: PHONE, code });
    expect(locked.status).toBe(401);

    // Reuse: fresh challenge, sign in, same code again must fail.
    repository.challenges[0].createdAt = new Date(Date.now() - 60_000);
    const verify = await signIn(app, sender);
    expect(verify.status).toBe(200);
    const reusedCode = sender.sent[sender.sent.length - 1].code;
    const reused = await request(app).post("/api/v1/auth/otp/verify")
      .send({ phone: PHONE, code: reusedCode });
    expect(reused.status).toBe(401);

    // Expiry: age the next challenge past its TTL.
    repository.challenges.forEach((c) => { c.createdAt = new Date(Date.now() - 60_000); });
    await request(app).post("/api/v1/auth/otp/request").send({ phone: PHONE });
    const expiredCode = sender.sent[sender.sent.length - 1].code;
    repository.challenges[repository.challenges.length - 1].expiresAt =
      new Date(Date.now() - 1000);
    const expired = await request(app).post("/api/v1/auth/otp/verify")
      .send({ phone: PHONE, code: expiredCode });
    expect(expired.status).toBe(401);
  });

  it("resend cooldown and per-phone caps rate-limit requests", async () => {
    const { app, repository } = setup();
    expect((await request(app).post("/api/v1/auth/otp/request")
      .send({ phone: PHONE })).status).toBe(202);
    const again = await request(app).post("/api/v1/auth/otp/request").send({ phone: PHONE });
    expect(again.status).toBe(429);
    expect(again.body.error.code).toBe("RATE_LIMITED");

    // Simulate hitting the hourly cap.
    const now = Date.now();
    repository.challenges.forEach((c) => { c.createdAt = new Date(now - 60_000); });
    for (let i = 0; i < 4; i++) {
      repository.challenges.push({
        ...repository.challenges[0],
        id: `cap-${i}`, createdAt: new Date(now - 50_000 - i * 1000)
      });
    }
    const capped = await request(app).post("/api/v1/auth/otp/request").send({ phone: PHONE });
    expect(capped.status).toBe(429);
  });

  it("refresh rotates, reuse revokes the family, logout revokes", async () => {
    const { app, sender } = setup();
    const verify = await signIn(app, sender);
    const firstRefresh = verify.body.refresh_token as string;

    const rotated = await request(app).post("/api/v1/auth/refresh")
      .send({ refresh_token: firstRefresh });
    expect(rotated.status).toBe(200);
    expect(rotated.body.refresh_token).not.toBe(firstRefresh);

    // Reusing the rotated token is theft: family revoked, newest also dead.
    const reuse = await request(app).post("/api/v1/auth/refresh")
      .send({ refresh_token: firstRefresh });
    expect(reuse.status).toBe(401);
    const newest = await request(app).post("/api/v1/auth/refresh")
      .send({ refresh_token: rotated.body.refresh_token });
    expect(newest.status).toBe(401);

    // Logout revokes a fresh session's refresh token.
    const { app: app2, sender: sender2 } = setup();
    const verify2 = await signIn(app2, sender2);
    expect((await request(app2).post("/api/v1/auth/logout")
      .send({ refresh_token: verify2.body.refresh_token })).status).toBe(204);
    expect((await request(app2).post("/api/v1/auth/refresh")
      .send({ refresh_token: verify2.body.refresh_token })).status).toBe(401);
  });

  it("me requires a valid access token", async () => {
    const { app } = setup();
    expect((await request(app).get("/api/v1/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/v1/auth/me")
      .set("Authorization", "Bearer garbage")).status).toBe(401);
  });

  it("production fails closed without WhatsApp config and without JWT_SECRET", async () => {
    expect(() => loadConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://example.invalid/db"
    })).toThrow(/JWT_SECRET/);

    const repository = new MemoryAuthRepository();
    const service = new AuthService({ repository, sender: null, jwtSecret: SECRET });
    await expect(service.requestOtp(PHONE)).rejects.toMatchObject({
      status: 503, code: "OTP_UNAVAILABLE"
    });
    expect(repository.challenges).toHaveLength(0);
  });

  it("invalid phone and code shapes use the standard error shape", async () => {
    const { app } = setup();
    const badPhone = await request(app).post("/api/v1/auth/otp/request")
      .send({ phone: "12345" });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error.code).toBe("VALIDATION_ERROR");
    const badCode = await request(app).post("/api/v1/auth/otp/verify")
      .send({ phone: PHONE, code: "12" });
    expect(badCode.status).toBe(400);
  });
});
