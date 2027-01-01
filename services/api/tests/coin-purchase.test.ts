import { createHmac } from "node:crypto";
import request from "supertest";
import { createApp } from "../src/app";
import { MemoryConnectsRepository } from "../src/modules/connects/repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const WORKER = "00000000-0000-4000-8000-000000004001";
const SECRET = "coin-purchase-test-secret-at-least-32";
const WEBHOOK_SECRET = "coin-webhook-test-secret-16+";

function repo() {
  const r = new MemoryConnectsRepository();
  r.addUser({ id: WORKER, role: "worker", displayName: "Worker" });
  return r;
}
function appWith(r: MemoryConnectsRepository, configured: boolean) {
  return createApp(
    {
      nodeEnv: "test" as const, port: 3000, corsOrigins: [],
      jwtSecret: SECRET,
      coinPayment: configured
        ? { provider: "testpay", keyId: "key_public", webhookSecret: WEBHOOK_SECRET }
        : undefined
    },
    undefined,
    { connectsRepository: r }
  );
}
const auth = () => ({
  Authorization: `Bearer ${signAccessToken(
    { id: WORKER, role: "worker", displayName: null, area: null }, SECRET)}`
});

describe("coin purchasing plans", () => {
  it("lists plans and reports purchases disabled when unconfigured", async () => {
    const app = appWith(repo(), false);
    const res = await request(app).get("/api/v1/me/coins/plans")
      .set(auth()).expect(200);
    expect(res.body.data.purchase_enabled).toBe(false);
    expect(res.body.data.plans).toHaveLength(3);
    expect(res.body.data.plans[0]).toMatchObject({
      id: "starter", total_coins: 100, price_paise: 4900, currency: "INR"
    });
    await request(app).get("/api/v1/me/coins/plans").expect(401);
  });

  it("unconfigured purchase is 503 and credits nothing", async () => {
    const r = repo();
    const app = appWith(r, false);
    const res = await request(app).post("/api/v1/me/coins/purchase")
      .set(auth())
      .send({ plan_id: "starter", idempotency_key: "test-key-0001" })
      .expect(503);
    expect(res.body.error.code).toBe("COIN_PURCHASE_UNAVAILABLE");
    const mine = await request(app).get("/api/v1/me/connects")
      .set(auth()).expect(200);
    expect(mine.body.data.coins).toBe(0);
  });

  it("configured purchase creates pending order, credits only via signed webhook, once", async () => {
    const r = repo();
    const app = appWith(r, true);
    const order = await request(app).post("/api/v1/me/coins/purchase")
      .set(auth())
      .send({ plan_id: "plus", idempotency_key: "test-key-0002" })
      .expect(201);
    expect(order.body.data.purchase).toMatchObject({
      plan_id: "plus", coins: 330, amount_paise: 12900, status: "pending"
    });
    expect(order.body.data.checkout.key_id).toBe("key_public");
    // Same idempotency key returns the same order, not a second one.
    const again = await request(app).post("/api/v1/me/coins/purchase")
      .set(auth())
      .send({ plan_id: "plus", idempotency_key: "test-key-0002" })
      .expect(201);
    expect(again.body.data.purchase.id).toBe(order.body.data.purchase.id);
    // No credit before payment confirmation.
    let mine = await request(app).get("/api/v1/me/connects")
      .set(auth()).expect(200);
    expect(mine.body.data.coins).toBe(0);

    const payload = JSON.stringify({
      order_id: order.body.data.purchase.id,
      payment_id: "pay_test_1", status: "paid", amount_paise: 12900
    });
    // Bad signature: refused, still no credit.
    await request(app).post("/api/v1/coins/purchase/webhook")
      .set("content-type", "application/json")
      .set("x-coin-payment-signature", "deadbeef")
      .send(payload).expect(401);
    const signature = createHmac("sha256", WEBHOOK_SECRET)
      .update(payload).digest("hex");
    const paid = await request(app).post("/api/v1/coins/purchase/webhook")
      .set("content-type", "application/json")
      .set("x-coin-payment-signature", signature)
      .send(payload).expect(200);
    expect(paid.body.data).toMatchObject({
      coins: 330, already_credited: false
    });
    // Replay: idempotent, no double credit.
    const replay = await request(app).post("/api/v1/coins/purchase/webhook")
      .set("content-type", "application/json")
      .set("x-coin-payment-signature", signature)
      .send(payload).expect(200);
    expect(replay.body.data).toMatchObject({
      coins: 330, already_credited: true
    });
    mine = await request(app).get("/api/v1/me/connects")
      .set(auth()).expect(200);
    expect(mine.body.data.coins).toBe(330);
    expect(mine.body.data.ledger[0]).toMatchObject({
      kind: "coin_purchase", coins_delta: 330
    });
  });

  it("unknown plan is 404 when configured", async () => {
    const app = appWith(repo(), true);
    await request(app).post("/api/v1/me/coins/purchase")
      .set(auth())
      .send({ plan_id: "nope", idempotency_key: "test-key-0003" })
      .expect(404);
  });
});
