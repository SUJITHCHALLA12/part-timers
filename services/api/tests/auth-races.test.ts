import { MemoryAuthRepository } from "../src/modules/auth/auth.repository";
import {
  AuthService, OTP_MAX_PER_IP_HOUR
} from "../src/modules/auth/auth.service";
import type { OtpSender } from "../src/modules/auth/sender";

const SECRET = "test-secret-at-least-32-characters-long";
const PHONE = "9876543210";

class FakeSender implements OtpSender {
  sent: Array<{ phone: string; code: string }> = [];
  failures = 0;
  async send(phone: string, code: string): Promise<void> {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error("send failed");
    }
    this.sent.push({ phone, code });
  }
}

function setup() {
  const repository = new MemoryAuthRepository();
  const sender = new FakeSender();
  const service = new AuthService({ repository, sender, jwtSecret: SECRET });
  return { repository, sender, service };
}

function settled<T>(results: PromiseSettledResult<T>[]) {
  return {
    ok: results.filter((r) => r.status === "fulfilled"),
    failed: results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected")
  };
}

describe("otp/refresh races", () => {
  it("parallel requests for one phone send only one code", async () => {
    const { service, sender, repository } = setup();
    const results = settled(await Promise.allSettled(
      Array.from({ length: 10 }, () => service.requestOtp(PHONE))));
    expect(results.ok).toHaveLength(1);
    expect(results.failed).toHaveLength(9);
    for (const failure of results.failed) {
      expect(failure.reason).toMatchObject({ status: 429, code: "RATE_LIMITED" });
    }
    expect(sender.sent).toHaveLength(1);
    expect(repository.challenges).toHaveLength(1);
  });

  it("parallel requests from one IP cannot exceed the hourly cap", async () => {
    const { service, sender } = setup();
    const phones = Array.from({ length: OTP_MAX_PER_IP_HOUR + 5 },
      (_, i) => `98765432${String(i).padStart(2, "0")}`);
    const results = settled(await Promise.allSettled(
      phones.map((phone) => service.requestOtp(phone, "203.0.113.7"))));
    expect(results.ok).toHaveLength(OTP_MAX_PER_IP_HOUR);
    expect(results.failed).toHaveLength(5);
    expect(sender.sent).toHaveLength(OTP_MAX_PER_IP_HOUR);
  });

  it("a failed send consumes no quota and starts no cooldown", async () => {
    const { service, sender, repository } = setup();
    sender.failures = 1;
    await expect(service.requestOtp(PHONE)).rejects.toMatchObject({
      status: 503, code: "OTP_UNAVAILABLE"
    });
    expect(repository.challenges).toHaveLength(0);
    // Immediate retry succeeds: no cooldown, no cap consumed.
    await expect(service.requestOtp(PHONE)).resolves.toBeTruthy();
    expect(sender.sent).toHaveLength(1);
    expect(repository.challenges).toHaveLength(1);
  });

  it("the same code cannot be consumed twice in parallel", async () => {
    const { service, sender } = setup();
    await service.requestOtp(PHONE);
    const code = sender.sent[0].code;
    const results = settled(await Promise.allSettled([
      service.verifyOtp(PHONE, code),
      service.verifyOtp(PHONE, code),
      service.verifyOtp(PHONE, code)
    ]));
    expect(results.ok).toHaveLength(1);
    expect(results.failed).toHaveLength(2);
    for (const failure of results.failed) {
      expect(failure.reason).toMatchObject({ status: 401, code: "OTP_INVALID" });
    }
  });

  it("parallel wrong codes cannot exceed the attempt cap", async () => {
    const { service, sender, repository } = setup();
    await service.requestOtp(PHONE);
    const wrong = sender.sent[0].code === "000000" ? "111111" : "000000";
    const results = settled(await Promise.allSettled(
      Array.from({ length: 12 }, () => service.verifyOtp(PHONE, wrong))));
    expect(results.ok).toHaveLength(0);
    expect(repository.challenges[0].attempts).toBe(5);
    await expect(service.verifyOtp(PHONE, sender.sent[0].code))
      .rejects.toMatchObject({ status: 401 });
  });

  it("parallel refreshes rotate once; the replay revokes the family", async () => {
    const { service, sender } = setup();
    await service.requestOtp(PHONE);
    const login = await service.verifyOtp(PHONE, sender.sent[0].code);
    if (!("refreshToken" in login)) throw new Error("expected a session");

    const results = settled(await Promise.allSettled([
      service.refresh(login.refreshToken),
      service.refresh(login.refreshToken)
    ]));
    expect(results.ok).toHaveLength(1);
    expect(results.failed).toHaveLength(1);
    expect(results.failed[0].reason).toMatchObject({
      status: 401, code: "SESSION_INVALID"
    });
    // The losing replay is reuse: even the winner's new token is dead.
    const winner = (results.ok[0] as PromiseFulfilledResult<
      Awaited<ReturnType<AuthService["refresh"]>>>).value;
    await expect(service.refresh(winner.refreshToken))
      .rejects.toMatchObject({ status: 401, code: "SESSION_INVALID" });
  });
});
