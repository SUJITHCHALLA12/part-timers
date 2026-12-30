import request from "supertest";
import { createApp } from "../src/app";
import { createHash } from "node:crypto";
import {
  MAX_PAYOUT_METHODS, MemoryPaymentsRepository, maskUpi,
  paymentFingerprint
} from "../src/modules/payments/payments.repository";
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

  it("billing name update preserves saved GSTIN; clear is explicit", async () => {
    const a = app();
    await request(a).put("/api/v1/me/billing-profile")
      .set("Authorization", auth(WORKER))
      .send({ billing_name: "Test Shop", gstin: "27ABCDE1234F1Z5" })
      .expect(200);
    const renamed = await request(a).put("/api/v1/me/billing-profile")
      .set("Authorization", auth(WORKER))
      .send({ billing_name: "Renamed Shop" }).expect(200);
    expect(renamed.body.data.gstin_masked).toBe("27*********1Z5");
    const cleared = await request(a).put("/api/v1/me/billing-profile")
      .set("Authorization", auth(WORKER))
      .send({ billing_name: "Renamed Shop", clear_gstin: true }).expect(200);
    expect(cleared.body.data.gstin_masked).toBeNull();
    await request(a).put("/api/v1/me/billing-profile")
      .set("Authorization", auth(WORKER))
      .send({ billing_name: "Renamed Shop", gstin: "27ABCDE1234F1Z5",
              clear_gstin: true })
      .expect(400);
  });

  it("re-saving the same UPI keeps it default", async () => {
    const a = app();
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(200);
    const again = await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(200);
    expect(again.body.data.is_default).toBe(true);
    const get = await request(a).get("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER)).expect(200);
    expect(get.body.data.payout_methods).toHaveLength(1);
  });

  it("deleting the default promotes the oldest remaining method", async () => {
    const a = app();
    const first = await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(200);
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "bank", holder_name: "Test Worker", bank_last4: "1234",
              ifsc: "SBIN0123456" })
      .expect(200);
    await request(a).delete(`/api/v1/me/payout-methods/${first.body.data.id}`)
      .set("Authorization", auth(WORKER)).expect(200);
    const get = await request(a).get("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER)).expect(200);
    expect(get.body.data.payout_methods).toHaveLength(1);
    expect(get.body.data.payout_methods[0].is_default).toBe(true);
    expect(get.body.data.payout_methods[0].type).toBe("bank");
  });

  it("short UPI local parts are masked in full", () => {
    expect(maskUpi("ab@okbank")).toBe("***@okbank");
    expect(maskUpi("abcd@okbank")).toBe("***@okbank");
    expect(maskUpi("testworker@okbank")).toBe("te***@okbank");
  });

  it("fingerprints are keyed, and legacy hashes upgrade on re-save", async () => {
    const secret = "fingerprint-test-secret-at-least-32-chars";
    const repo = new MemoryPaymentsRepository(secret);
    const a = app(repo);
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(200);
    const stored = [...repo.methods.values()][0];
    expect(stored.upi_hash).toBe(
      paymentFingerprint(secret, "testworker@okbank"));
    expect(stored.upi_hash).not.toBe(
      createHash("sha256").update("testworker@okbank").digest("hex"));
    // Simulate a pre-fix row, then re-save: same row, keyed hash.
    stored.upi_hash =
      createHash("sha256").update("testworker@okbank").digest("hex");
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(200);
    expect(repo.methods.size).toBe(1);
    expect([...repo.methods.values()][0].upi_hash).toBe(
      paymentFingerprint(secret, "testworker@okbank"));
  });

  it("deleted accounts cannot recreate payment details", async () => {
    const repo = new MemoryPaymentsRepository();
    repo.deletedUserIds.add(WORKER);
    const a = app(repo);
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "upi", holder_name: "Test Worker", upi_id: "testworker@okbank" })
      .expect(401);
    await request(a).put("/api/v1/me/billing-profile")
      .set("Authorization", auth(WORKER))
      .send({ billing_name: "Test Shop" }).expect(401);
    expect(repo.methods.size).toBe(0);
    expect(repo.billing.size).toBe(0);
  });

  it("payout methods are capped at the read limit", async () => {
    const a = app();
    for (let i = 0; i < MAX_PAYOUT_METHODS; i += 1) {
      await request(a).put("/api/v1/me/payout-methods")
        .set("Authorization", auth(WORKER))
        .send({ type: "bank", holder_name: "Test Worker",
                bank_last4: String(1000 + i), ifsc: "SBIN0123456" })
        .expect(200);
    }
    await request(a).put("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER))
      .send({ type: "bank", holder_name: "Test Worker", bank_last4: "9999",
              ifsc: "SBIN0123456" })
      .expect(409);
    const get = await request(a).get("/api/v1/me/payout-methods")
      .set("Authorization", auth(WORKER)).expect(200);
    expect(get.body.data.payout_methods).toHaveLength(MAX_PAYOUT_METHODS);
  });
});
