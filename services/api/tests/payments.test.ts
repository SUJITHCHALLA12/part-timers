import request from "supertest";
import { createApp } from "../src/app";
import { MemoryPaymentsRepository } from "../src/modules/payments/payments.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const WORKER = "00000000-0000-4000-8000-000000000a01";
const OTHER = "00000000-0000-4000-8000-000000000a02";
const SECRET = "payments-test-secret-at-least-32-chars";

function app(repo = new MemoryPaymentsRepository()) {
  return createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
    undefined,
    { paymentsRepository: repo }
  );
}
const auth = (userId: string) =>
  `Bearer ${signAccessToken({ id: userId, role: "both", displayName: null, area: null }, SECRET)}`;

describe("payment details", () => {
  it("requires auth", async () => {
    await request(app()).get("/api/v1/me/payout-methods").expect(401);
  });

  it("saves UPI masked, never returns the full id", async () => {
    const a = app();
    const put = await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(200);
    expect(put.body.data.masked).toBe("te***@okbank");
    expect(put.body.data.is_default).toBe(true);
    expect(put.body.data.verification_status).toBe("pending");
    expect(JSON.stringify(put.body)).not.toContain("testworker@okbank");

    const get = await request(a).get("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER)).expect(200);
    expect(get.body.data.payments_status).toBe("coming_soon");
    expect(JSON.stringify(get.body)).not.toContain("testworker");
  });

  it("saves bank last4 + IFSC only, rejects full account numbers", async () => {
    const a = app();
    const put = await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "bank", holder_name: "Test Worker", bank_last4: "1234", ifsc: "sbin0123456" })
      .expect(200);
    expect(put.body.data.masked).toBe("••••1234");
    expect(put.body.data.ifsc).toBe("SBIN0123456");

    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "bank", holder_name: "Test Worker", bank_last4: "1234",
              ifsc: "SBIN0123456", account_number: "123456789012" })
      .expect(400);
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "bank", holder_name: "Test Worker", bank_last4: "123456789012",
              ifsc: "SBIN0123456" })
      .expect(400);
  });

  it("validates UPI, IFSC and GSTIN formats", async () => {
    const a = app();
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "not-a-upi" })
      .expect(400);
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "bank", holder_name: "Test Worker", bank_last4: "1234", ifsc: "BAD" })
      .expect(400);
    await request(a).put("/api/v1/me/billing-profile")
      .set("Authorization", auth(WORKER))
      .send({ billing_name: "Test Shop", gstin: "123" })
      .expect(400);
  });

  it("billing GSTIN is masked on read", async () => {
    const a = app();
    const put = await request(a).put("/api/v1/me/billing-profile")
      .set("Authorization", auth(WORKER))
      .send({ billing_name: "Test Shop", gstin: "27ABCDE1234F1Z5" })
      .expect(200);
    expect(put.body.data.gstin_masked).toBe("27*********1Z5");
    expect(JSON.stringify(put.body)).not.toContain("27ABCDE1234F1Z5");
  });

  it("ownership: other users cannot see or delete methods", async () => {
    const repo = new MemoryPaymentsRepository();
    const a = app(repo);
    const put = await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(200);
    const id = put.body.data.id;

    const other = await request(a).get("/api/v1/me/payout-methods")
      .set("Authorization", auth(OTHER)).expect(200);
    expect(other.body.data.payout_methods).toEqual([]);

    await request(a).delete(`/api/v1/me/payout-methods/${id}`)
      .set("Authorization", auth(OTHER)).expect(404);
    await request(a).delete(`/api/v1/me/payout-methods/${id}`)
      .set("Authorization", auth(WORKER)).expect(200);
  });

  it("default switching keeps exactly one default", async () => {
    const a = app();
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(200);
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "bank", holder_name: "Test Worker", bank_last4: "1234",
              ifsc: "SBIN0123456", is_default: true })
      .expect(200);
    const get = await request(a).get("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER)).expect(200);
    const defaults = get.body.data.payout_methods.filter(
      (m: { is_default: boolean }) => m.is_default);
    expect(defaults).toHaveLength(1);
    expect(defaults[0].type).toBe("bank");
  });
});
