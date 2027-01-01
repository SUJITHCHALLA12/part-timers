import request from "supertest";
import { createApp } from "../src/app";
import { MemoryOnboardingRepository } from "../src/modules/auth/onboarding";
import { signAccessToken } from "../src/modules/auth/tokens";

const USER = "00000000-0000-4000-8000-000000002101";
const SECRET = "onboarding-test-secret-at-least-32-chars";
const auth = () => `Bearer ${signAccessToken(
  { id: USER, role: "worker", displayName: null, area: null }, SECRET)}`;

function appWith(sender: { send: jest.Mock } | null) {
  return createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
    undefined,
    { onboardingRepository: new MemoryOnboardingRepository(),
      emailOtpSender: sender }
  );
}

describe("signup onboarding", () => {
  it("requires auth and starts at profile step", async () => {
    const app = appWith(null);
    await request(app).get("/api/v1/auth/onboarding").expect(401);
    const res = await request(app).get("/api/v1/auth/onboarding")
      .set("Authorization", auth()).expect(200);
    expect(res.body.data.next_step).toBe("profile");
  });

  it("profile -> gmail otp -> tour completes signup", async () => {
    let code = "";
    const sender = { send: jest.fn(async (_email: string, c: string) => { code = c; }) };
    const app = appWith(sender);
    const profile = await request(app).put("/api/v1/auth/onboarding/profile")
      .set("Authorization", auth())
      .send({ first_name: "Asha", last_name: "Rao",
        date_of_birth: "2000-01-15", qualification: "BSc" })
      .expect(200);
    expect(profile.body.data.next_step).toBe("email");

    await request(app).post("/api/v1/auth/onboarding/email/request")
      .set("Authorization", auth())
      .send({ email: "asha@example.com" }).expect(400);
    await request(app).post("/api/v1/auth/onboarding/email/request")
      .set("Authorization", auth())
      .send({ email: "asha@gmail.com" }).expect(202);
    expect(sender.send).toHaveBeenCalledTimes(1);

    await request(app).post("/api/v1/auth/onboarding/email/verify")
      .set("Authorization", auth())
      .send({ email: "asha@gmail.com", code: "000000" === code ? "111111" : "000000" })
      .expect(400);
    const verified = await request(app)
      .post("/api/v1/auth/onboarding/email/verify")
      .set("Authorization", auth())
      .send({ email: "asha@gmail.com", code }).expect(200);
    expect(verified.body.data.email_verified).toBe(true);
    expect(verified.body.data.next_step).toBe("tour");

    const done = await request(app).post("/api/v1/auth/onboarding/tour/complete")
      .set("Authorization", auth()).send({}).expect(200);
    expect(done.body.data.next_step).toBe("done");
    expect(done.body.data.tour_complete).toBe(true);
  });

  it("rejects under-18 and missing qualification/role", async () => {
    const app = appWith(null);
    await request(app).put("/api/v1/auth/onboarding/profile")
      .set("Authorization", auth())
      .send({ first_name: "A", last_name: "B",
        date_of_birth: "2020-01-01", current_role: "Student" })
      .expect(400);
    await request(app).put("/api/v1/auth/onboarding/profile")
      .set("Authorization", auth())
      .send({ first_name: "A", last_name: "B", date_of_birth: "2000-01-01" })
      .expect(400);
  });

  it("email otp fails closed when sender unconfigured", async () => {
    const app = appWith(null);
    const res = await request(app).post("/api/v1/auth/onboarding/email/request")
      .set("Authorization", auth())
      .send({ email: "asha@gmail.com" }).expect(503);
    expect(res.body.error.code).toBe("EMAIL_OTP_UNAVAILABLE");
  });
});
