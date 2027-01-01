import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import {
  MemoryConnectsRepository,
  PgConnectsRepository,
  normalizeReferralCode
} from "../src/modules/connects/repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const WORKER = "00000000-0000-4000-8000-000000003001";
const WORKER2 = "00000000-0000-4000-8000-000000003002";
const REFERRER = "00000000-0000-4000-8000-000000003003";
const CLIENT = "00000000-0000-4000-8000-000000003004";
const IDLE_CLIENT = "00000000-0000-4000-8000-000000003005";
const JOB = "00000000-0000-4000-8000-000000003006";
const SECRET = "connects-test-secret-at-least-32-chars";

function seededRepo(): MemoryConnectsRepository {
  const repo = new MemoryConnectsRepository();
  repo.addUser({ id: WORKER, role: "worker", displayName: "Worker One" });
  repo.addUser({ id: WORKER2, role: "worker", displayName: "Worker Two" });
  repo.addUser({
    id: REFERRER, role: "worker", displayName: "Referrer",
    referralCode: "ABCD2345EF"
  });
  repo.addUser({
    id: CLIENT, role: "employer", displayName: "Corner Store", area: "Central"
  });
  repo.addUser({
    id: IDLE_CLIENT, role: "employer", displayName: "Idle Shop", area: "Central"
  });
  repo.addJob({
    id: JOB, employerId: CLIENT, title: "Shop helper",
    category: "shop_helper", area: "Central", payAmountPaise: 40000,
    payPeriod: "day", status: "open",
    createdAt: "2027-01-01T00:00:00.000Z"
  });
  return repo;
}

function appWith(repo: MemoryConnectsRepository) {
  return createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
    undefined,
    { connectsRepository: repo }
  );
}

function token(id: string, role: "worker" | "employer" | "both") {
  return signAccessToken({ id, role, displayName: null, area: null }, SECRET);
}
const asWorker = () => ({ Authorization: `Bearer ${token(WORKER, "worker")}` });
const asWorker2 = () => ({ Authorization: `Bearer ${token(WORKER2, "worker")}` });
const asClient = () => ({ Authorization: `Bearer ${token(CLIENT, "employer")}` });

describe("connects + referral coins", () => {
  it("normalises referral codes as pasted", () => {
    expect(normalizeReferralCode(" abcd-2345 ef ")).toBe("ABCD2345EF");
  });

  it("requires auth and worker role for discovery", async () => {
    const app = appWith(seededRepo());
    await request(app).get("/api/v1/me/connects").expect(401);
    await request(app).get("/api/v1/clients").set(asClient()).expect(403);
  });

  it("starter grant: 5 connects, own code, rates and ledger", async () => {
    const app = appWith(seededRepo());
    const res = await request(app).get("/api/v1/me/connects")
      .set(asWorker()).expect(200);
    expect(res.body.data.connects).toBe(5);
    expect(res.body.data.coins).toBe(0);
    expect(res.body.data.referral_code).toMatch(/^[A-Z0-9]{10}$/);
    expect(res.body.data.rates).toEqual({
      starter_connects: 5, connect_cost: 1, coins_per_connect: 10,
      referrer_coins: 50, referee_coins: 20
    });
    expect(res.body.data.referral).toMatchObject({
      redeemed: false, referrals_count: 0
    });
    expect(res.body.data.incoming).toEqual([]);
    expect(res.body.data.outgoing).toEqual([]);
    expect(res.body.data.ledger[0]).toMatchObject({
      kind: "starter_grant", connects_delta: 5,
      balance_connects_after: 5
    });
    // Idempotent: a second read does not grant another 5.
    const again = await request(app).get("/api/v1/me/connects")
      .set(asWorker()).expect(200);
    expect(again.body.data.connects).toBe(5);
    expect(again.body.data.referral_code).toBe(res.body.data.referral_code);
  });

  it("redeem once: referee +20, referrer +50, then 409", async () => {
    const app = appWith(seededRepo());
    const res = await request(app).post("/api/v1/me/connects/redeem")
      .set(asWorker()).send({ code: "abcd-2345ef" }).expect(200);
    expect(res.body.data).toMatchObject({
      coins: 20, coins_awarded: 20, referrer_coins_awarded: 50,
      referrer_name: "Referrer"
    });
    const referrer = await request(app).get("/api/v1/me/connects")
      .set({ Authorization: `Bearer ${token(REFERRER, "worker")}` })
      .expect(200);
    expect(referrer.body.data.coins).toBe(50);
    expect(referrer.body.data.referral).toMatchObject({
      referrals_count: 1, coins_earned_as_referrer: 50
    });

    const again = await request(app).post("/api/v1/me/connects/redeem")
      .set(asWorker()).send({ code: "ABCD2345EF" }).expect(409);
    expect(again.body.error.code).toBe("REFERRAL_ALREADY_REDEEMED");

    const missing = await request(app).post("/api/v1/me/connects/redeem")
      .set(asWorker2()).send({ code: "ZZZZ9999ZZ" }).expect(404);
    expect(missing.body.error.code).toBe("REFERRAL_CODE_NOT_FOUND");

    const mine = await request(app).get("/api/v1/me/connects")
      .set(asWorker2()).expect(200);
    const self = await request(app).post("/api/v1/me/connects/redeem")
      .set(asWorker2()).send({ code: mine.body.data.referral_code })
      .expect(400);
    expect(self.body.error.code).toBe("REFERRAL_SELF");
  });

  it("exchange: 10 coins = 1 connect, insufficient coins 409", async () => {
    const app = appWith(seededRepo());
    await request(app).post("/api/v1/me/connects/redeem")
      .set(asWorker()).send({ code: "ABCD2345EF" }).expect(200);
    const res = await request(app).post("/api/v1/me/connects/exchange")
      .set(asWorker()).send({ connects: 2 }).expect(200);
    expect(res.body.data).toMatchObject({ coins: 0, connects: 7 });

    const broke = await request(app).post("/api/v1/me/connects/exchange")
      .set(asWorker()).send({ connects: 1 }).expect(409);
    expect(broke.body.error.code).toBe("INSUFFICIENT_COINS");
    await request(app).post("/api/v1/me/connects/exchange")
      .set(asWorker()).send({ connects: 0 }).expect(400);
  });

  it("discover lists only employers with open jobs, no phone", async () => {
    const app = appWith(seededRepo());
    const res = await request(app).get("/api/v1/clients")
      .set(asWorker()).expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      id: CLIENT, display_name: "Corner Store", open_jobs_count: 1,
      categories: ["shop_helper"], connect_status: null, can_connect: true
    });
    expect(res.body.data[0].latest_open_job.id).toBe(JOB);
    expect(JSON.stringify(res.body)).not.toMatch(/phone/i);
  });

  it("send costs 1, duplicate pending 409, accept keeps the spend", async () => {
    const app = appWith(seededRepo());
    const sent = await request(app)
      .post(`/api/v1/clients/${CLIENT}/connect`)
      .set(asWorker()).send({ job_id: JOB, message: "I can help on weekends" })
      .expect(201);
    expect(sent.body.data.connects).toBe(4);
    expect(sent.body.data.request).toMatchObject({
      client_id: CLIENT, job_id: JOB, status: "pending", refunded: false
    });
    const requestId = sent.body.data.request.id;

    const dup = await request(app)
      .post(`/api/v1/clients/${CLIENT}/connect`)
      .set(asWorker()).send({}).expect(409);
    expect(dup.body.error.code).toBe("CONNECT_ALREADY_PENDING");

    const clientMine = await request(app).get("/api/v1/me/connects")
      .set(asClient()).expect(200);
    expect(clientMine.body.data.incoming).toHaveLength(1);
    expect(clientMine.body.data.incoming[0].worker_name).toBe("Worker One");

    // The worker cannot accept their own request.
    await request(app).post(`/api/v1/me/connects/${requestId}/accept`)
      .set(asWorker()).send({}).expect(403);

    const accepted = await request(app)
      .post(`/api/v1/me/connects/${requestId}/accept`)
      .set(asClient()).send({}).expect(200);
    expect(accepted.body.data).toMatchObject({
      refunded_connects: 0, request: { status: "accepted" }
    });
    // Replay is a no-op; flipping to decline is a conflict.
    await request(app).post(`/api/v1/me/connects/${requestId}/accept`)
      .set(asClient()).send({}).expect(200);
    await request(app).post(`/api/v1/me/connects/${requestId}/decline`)
      .set(asClient()).send({}).expect(409);

    const mine = await request(app).get("/api/v1/me/connects")
      .set(asWorker()).expect(200);
    expect(mine.body.data.connects).toBe(4);
    expect(mine.body.data.outgoing[0].status).toBe("accepted");

    const again = await request(app)
      .post(`/api/v1/clients/${CLIENT}/connect`)
      .set(asWorker()).send({}).expect(409);
    expect(again.body.error.code).toBe("ALREADY_CONNECTED");
  });

  it("decline refunds 1 exactly once and allows a re-send", async () => {
    const app = appWith(seededRepo());
    const sent = await request(app)
      .post(`/api/v1/clients/${CLIENT}/connect`)
      .set(asWorker2()).send({}).expect(201);
    expect(sent.body.data.connects).toBe(4);
    const requestId = sent.body.data.request.id;

    const declined = await request(app)
      .post(`/api/v1/me/connects/${requestId}/decline`)
      .set(asClient()).send({}).expect(200);
    expect(declined.body.data).toMatchObject({
      refunded_connects: 1,
      request: { status: "declined", refunded: true }
    });
    const replay = await request(app)
      .post(`/api/v1/me/connects/${requestId}/decline`)
      .set(asClient()).send({}).expect(200);
    expect(replay.body.data.refunded_connects).toBe(0);

    const mine = await request(app).get("/api/v1/me/connects")
      .set(asWorker2()).expect(200);
    expect(mine.body.data.connects).toBe(5);
    expect(mine.body.data.ledger.map((e: { kind: string }) => e.kind))
      .toEqual(["connect_refund", "connect_sent", "starter_grant"]);

    const resent = await request(app)
      .post(`/api/v1/clients/${CLIENT}/connect`)
      .set(asWorker2()).send({}).expect(201);
    expect(resent.body.data.connects).toBe(4);
  });

  it("rejects no-open-job clients and contact details in message", async () => {
    const app = appWith(seededRepo());
    const idle = await request(app)
      .post(`/api/v1/clients/${IDLE_CLIENT}/connect`)
      .set(asWorker()).send({}).expect(409);
    expect(idle.body.error.code).toBe("CLIENT_NOT_HIRING");

    const contact = await request(app)
      .post(`/api/v1/clients/${CLIENT}/connect`)
      .set(asWorker()).send({ message: "Call me on 9876543210" })
      .expect(400);
    expect(contact.body.error.code).toBe("CONTACT_DETAILS_NOT_ALLOWED");

    const self = await request(app)
      .post(`/api/v1/clients/${WORKER}/connect`)
      .set(asWorker()).send({}).expect(400);
    expect(self.body.error.code).toBe("CONNECT_SELF");
  });

  it("pg exchange locks the wallet and writes wallet + ledger together", async () => {
    const queries: Array<{ text: string; params?: unknown[] }> = [];
    const run = async (text: string, params?: unknown[]) => {
      queries.push({ text, params });
      if (text.includes("FROM users") && text.includes("FOR UPDATE")) {
        return { rows: [{
          id: WORKER, role: "worker", display_name: "Worker One",
          referral_code: "ABCD2345EF"
        }] };
      }
      if (text.includes("INSERT INTO connect_wallets")) return { rows: [] };
      if (text.includes("FROM connect_wallets")) {
        return { rows: [{ coins: 25, connects: 5 }] };
      }
      return { rows: [] };
    };
    const pool = {
      query: run,
      connect: async () => ({ query: run, release: () => undefined })
    } as unknown as DbPool;

    const result = await new PgConnectsRepository(pool)
      .exchangeCoins(WORKER, 2);
    expect(result).toEqual({
      coins: 5, connects: 7, referral_code: "ABCD2345EF"
    });
    expect(queries[0].text).toBe("BEGIN");
    expect(queries[queries.length - 1].text).toBe("COMMIT");
    const walletUpdate = queries.find((q) => q.text.includes("UPDATE connect_wallets"));
    expect(walletUpdate?.params).toEqual([WORKER, 5, 7]);
    const ledger = queries.find((q) => q.text.includes("INSERT INTO connect_ledger"));
    expect(ledger?.params).toEqual([
      WORKER, "coin_exchange", -20, 2, 5, 7, null, null
    ]);
  });
});
