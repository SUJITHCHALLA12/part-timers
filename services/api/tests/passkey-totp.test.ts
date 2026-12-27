import { Secret, TOTP } from "otpauth";
import request from "supertest";
import { createApp } from "../src/app";
import type { Config } from "../src/config";
import { MemoryAuthRepository } from "../src/modules/auth/auth.repository";
import { MemoryPasskeyRepository } from "../src/modules/auth/passkey.repository";
import type { WebAuthnLib } from "../src/modules/auth/passkey.service";
import { MemoryTotpRepository } from "../src/modules/auth/totp.repository";
import type { OtpSender } from "../src/modules/auth/sender";

const SECRET = "test-secret-at-least-32-characters-long";
const PHONE = "9876543210";

class FakeSender implements OtpSender {
  sent: Array<{ phone: string; code: string }> = [];
  async send(phone: string, code: string): Promise<void> {
    this.sent.push({ phone, code });
  }
}

/** Fake WebAuthn library: deterministic challenges and counters. */
function fakeLib(state: { counter: number }): WebAuthnLib {
  let n = 0;
  return {
    generateRegistrationOptions: (async (opts: never) => {
      n += 1;
      return {
        challenge: `reg-challenge-${n}`, rp: { id: "localhost", name: "Part-Timers" },
        user: { id: "dXNlcg", name: "u", displayName: "u" },
        pubKeyCredParams: [], excludeCredentials: (opts as { excludeCredentials: unknown }).excludeCredentials,
        authenticatorSelection: (opts as { authenticatorSelection: unknown }).authenticatorSelection
      };
    }) as never,
    verifyRegistrationResponse: (async (opts: { response: { id: string } }) => ({
      verified: true,
      registrationInfo: {
        credential: {
          id: opts.response.id,
          publicKey: new Uint8Array([1, 2, 3]),
          counter: state.counter
        },
        credentialDeviceType: "multiDevice",
        credentialBackedUp: true
      }
    })) as never,
    generateAuthenticationOptions: (async () => {
      n += 1;
      return { challenge: `auth-challenge-${n}`, rpId: "localhost", allowCredentials: [] };
    }) as never,
    verifyAuthenticationResponse: (async (opts: { response: { id: string } }) => ({
      verified: true,
      authenticationInfo: {
        credentialID: opts.response.id,
        newCounter: state.counter,
        userVerified: true,
        credentialDeviceType: "multiDevice",
        credentialBackedUp: true,
        origin: "http://localhost:3000",
        rpID: "localhost"
      }
    })) as never
  };
}

function setup() {
  const authRepository = new MemoryAuthRepository();
  const passkeyRepository = new MemoryPasskeyRepository();
  const totpRepository = new MemoryTotpRepository();
  const sender = new FakeSender();
  const libState = { counter: 1 };
  const config: Config = {
    nodeEnv: "test", port: 3000, corsOrigins: [], jwtSecret: SECRET,
    webauthn: { rpId: "localhost", rpName: "Part-Timers", origins: ["http://localhost:3000"] }
  };
  const app = createApp(config, undefined, {
    authRepository, otpSender: sender, passkeyRepository,
    totpRepository, webAuthnLib: fakeLib(libState)
  });
  return { app, authRepository, passkeyRepository, totpRepository, sender, libState };
}

type App = ReturnType<typeof setup>["app"];

async function signIn(app: App, sender: FakeSender, phone = PHONE) {
  await request(app).post("/api/v1/auth/otp/request").send({ phone });
  const code = sender.sent[sender.sent.length - 1].code;
  const verify = await request(app).post("/api/v1/auth/otp/verify").send({ phone, code });
  expect(verify.status).toBe(200);
  return verify.body;
}

async function registerPasskey(app: App, accessToken: string, credentialId = "cred-1") {
  const options = await request(app).post("/api/v1/auth/passkeys/register/options")
    .set("Authorization", `Bearer ${accessToken}`);
  expect(options.status).toBe(200);
  const verify = await request(app).post("/api/v1/auth/passkeys/register/verify")
    .set("Authorization", `Bearer ${accessToken}`)
    .send({
      challenge_id: options.body.challenge_id,
      name: "My phone",
      response: { id: credentialId, type: "public-key", response: { transports: ["internal"] } }
    });
  return { options, verify };
}

function totpCode(secretBase32: string): string {
  return new TOTP({
    issuer: "Part-Timers", label: "user", algorithm: "SHA1",
    digits: 6, period: 30, secret: Secret.fromBase32(secretBase32)
  }).generate();
}

describe("passkeys", () => {
  it("register options require screen-lock verification and exclude existing", async () => {
    const { app, sender } = setup();
    const session = await signIn(app, sender);
    const { options, verify } = await registerPasskey(app, session.access_token);
    expect(options.body.options.authenticatorSelection.userVerification).toBe("required");
    expect(verify.status).toBe(201);
    expect(verify.body.passkey.name).toBe("My phone");
    expect(JSON.stringify(verify.body)).not.toContain("cred-1");

    const again = await request(app).post("/api/v1/auth/passkeys/register/options")
      .set("Authorization", `Bearer ${session.access_token}`);
    expect(again.body.options.excludeCredentials).toEqual([
      { id: "cred-1", transports: ["internal"] }
    ]);
  });

  it("challenge is single-use", async () => {
    const { app, sender } = setup();
    const session = await signIn(app, sender);
    const options = await request(app).post("/api/v1/auth/passkeys/register/options")
      .set("Authorization", `Bearer ${session.access_token}`);
    const body = {
      challenge_id: options.body.challenge_id,
      response: { id: "cred-1", type: "public-key", response: {} }
    };
    const first = await request(app).post("/api/v1/auth/passkeys/register/verify")
      .set("Authorization", `Bearer ${session.access_token}`).send(body);
    expect(first.status).toBe(201);
    const second = await request(app).post("/api/v1/auth/passkeys/register/verify")
      .set("Authorization", `Bearer ${session.access_token}`).send(body);
    expect(second.status).toBe(401);
    expect(second.body.error.code).toBe("PASSKEY_INVALID");
  });

  it("passkey login issues a session; counter regression is rejected", async () => {
    const { app, sender, libState } = setup();
    const session = await signIn(app, sender);
    await registerPasskey(app, session.access_token);

    libState.counter = 2;
    const options = await request(app).post("/api/v1/auth/passkeys/login/options");
    expect(options.status).toBe(200);
    const login = await request(app).post("/api/v1/auth/passkeys/login/verify").send({
      challenge_id: options.body.challenge_id,
      response: { id: "cred-1", type: "public-key", response: {} }
    });
    expect(login.status).toBe(200);
    expect(login.body.access_token).toBeTruthy();
    expect(login.body.user.id).toBe(session.user.id);

    libState.counter = 1;
    const options2 = await request(app).post("/api/v1/auth/passkeys/login/options");
    const cloned = await request(app).post("/api/v1/auth/passkeys/login/verify").send({
      challenge_id: options2.body.challenge_id,
      response: { id: "cred-1", type: "public-key", response: {} }
    });
    expect(cloned.status).toBe(401);
  });

  it("list and delete are owner-only", async () => {
    const { app, sender } = setup();
    const owner = await signIn(app, sender);
    const { verify } = await registerPasskey(app, owner.access_token);
    const other = await signIn(app, sender, "8765432109");

    const list = await request(app).get("/api/v1/auth/passkeys")
      .set("Authorization", `Bearer ${owner.access_token}`);
    expect(list.body.passkeys).toHaveLength(1);

    const foreignDelete = await request(app)
      .delete(`/api/v1/auth/passkeys/${verify.body.passkey.id}`)
      .set("Authorization", `Bearer ${other.access_token}`);
    expect(foreignDelete.status).toBe(404);

    const ownDelete = await request(app)
      .delete(`/api/v1/auth/passkeys/${verify.body.passkey.id}`)
      .set("Authorization", `Bearer ${owner.access_token}`);
    expect(ownDelete.status).toBe(204);
  });
});

describe("totp two-step verification", () => {
  async function enableTotp(app: App, accessToken: string) {
    const setupRes = await request(app).post("/api/v1/auth/totp/setup")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(setupRes.status).toBe(200);
    expect(setupRes.body.otpauth_uri).toContain("otpauth://totp/");
    const confirm = await request(app).post("/api/v1/auth/totp/confirm")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ code: totpCode(setupRes.body.secret) });
    expect(confirm.status).toBe(200);
    expect(confirm.body.recovery_codes).toHaveLength(10);
    return { secret: setupRes.body.secret as string, recovery: confirm.body.recovery_codes as string[] };
  }

  it("setup + confirm enables; status reports recovery codes", async () => {
    const { app, sender } = setup();
    const session = await signIn(app, sender);
    await enableTotp(app, session.access_token);
    const status = await request(app).get("/api/v1/auth/totp/status")
      .set("Authorization", `Bearer ${session.access_token}`);
    expect(status.body).toEqual({ enabled: true, recovery_codes_remaining: 10 });
  });

  it("login is gated by TOTP; verify exchanges mfa_token for a session", async () => {
    const { app, sender } = setup();
    const session = await signIn(app, sender);
    const { secret } = await enableTotp(app, session.access_token);

    const gated = await signIn(app, sender);
    expect(gated.mfa_required).toBe(true);
    expect(gated.access_token).toBeUndefined();

    // Same time-step code as confirm is replay and must be rejected;
    // use a recovery code path in the next test, here wait-free check:
    const replay = await request(app).post("/api/v1/auth/totp/verify")
      .send({ mfa_token: gated.mfa_token, code: totpCode(secret) });
    expect(replay.status).toBe(401);
  });

  it("recovery code works once and only once", async () => {
    const { app, sender } = setup();
    const session = await signIn(app, sender);
    const { recovery } = await enableTotp(app, session.access_token);

    const gated = await signIn(app, sender);
    const ok = await request(app).post("/api/v1/auth/totp/verify")
      .send({ mfa_token: gated.mfa_token, code: recovery[0] });
    expect(ok.status).toBe(200);
    expect(ok.body.access_token).toBeTruthy();

    const gated2 = await signIn(app, sender);
    const reused = await request(app).post("/api/v1/auth/totp/verify")
      .send({ mfa_token: gated2.mfa_token, code: recovery[0] });
    expect(reused.status).toBe(401);

    const tokenReuse = await request(app).post("/api/v1/auth/totp/verify")
      .send({ mfa_token: gated.mfa_token, code: recovery[1] });
    expect(tokenReuse.status).toBe(429);
  });

  it("five wrong codes invalidate the mfa_token", async () => {
    const { app, sender } = setup();
    const session = await signIn(app, sender);
    const { recovery } = await enableTotp(app, session.access_token);
    const gated = await signIn(app, sender);
    for (let i = 0; i < 5; i++) {
      const res = await request(app).post("/api/v1/auth/totp/verify")
        .send({ mfa_token: gated.mfa_token, code: "000000" });
      expect(res.status).toBe(401);
    }
    const blocked = await request(app).post("/api/v1/auth/totp/verify")
      .send({ mfa_token: gated.mfa_token, code: recovery[0] });
    expect(blocked.status).toBe(429);
  });

  it("disable requires a valid code", async () => {
    const { app, sender } = setup();
    const session = await signIn(app, sender);
    const { recovery } = await enableTotp(app, session.access_token);

    const wrong = await request(app).delete("/api/v1/auth/totp")
      .set("Authorization", `Bearer ${session.access_token}`)
      .send({ code: "000000" });
    expect(wrong.status).toBe(401);

    const ok = await request(app).delete("/api/v1/auth/totp")
      .set("Authorization", `Bearer ${session.access_token}`)
      .send({ code: recovery[1] });
    expect(ok.status).toBe(204);

    const status = await request(app).get("/api/v1/auth/totp/status")
      .set("Authorization", `Bearer ${session.access_token}`);
    expect(status.body.enabled).toBe(false);
  });
});
