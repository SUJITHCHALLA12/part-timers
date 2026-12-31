import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { signAccessToken } from "../src/modules/auth/tokens";
import {
  containsContactInfo, MemoryMessagingRepository, PgMessagingRepository
} from "../src/modules/messaging/messaging.repository";

const WORKER = "00000000-0000-4000-8000-000000002001";
const EMPLOYER = "00000000-0000-4000-8000-000000002002";
const OUTSIDER = "00000000-0000-4000-8000-000000002003";
const APPLICATION = "00000000-0000-4000-8000-000000002101";
const JOB = "00000000-0000-4000-8000-000000002102";
const SECRET = "messaging-test-secret-at-least-32ch";

function setup(status = "hired") {
  const repository = new MemoryMessagingRepository();
  repository.applications.set(APPLICATION, {
    job_id: JOB, job_title: "Shop helper",
    worker_id: WORKER, employer_id: EMPLOYER, status
  });
  const app = createApp(
    { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
    undefined,
    { messagingRepository: repository }
  );
  const token = (id: string) => signAccessToken(
    { id, role: "both", displayName: null, area: null }, SECRET);
  return { app, repository, token };
}

async function open(app: ReturnType<typeof setup>["app"], token: string) {
  const res = await request(app).post("/api/v1/conversations")
    .set("Authorization", `Bearer ${token}`)
    .send({ application_id: APPLICATION }).expect(201);
  return res.body.data.id as string;
}

describe("messaging", () => {
  it("requires auth", async () => {
    const { app } = setup();
    await request(app).get("/api/v1/conversations").expect(401);
  });

  it("hired pair can open, send, read and clear unread", async () => {
    const { app, repository, token } = setup();
    const conversationId = await open(app, token(WORKER));
    // Re-opening the same hire returns the same conversation.
    const again = await request(app).post("/api/v1/conversations")
      .set("Authorization", `Bearer ${token(EMPLOYER)}`)
      .send({ application_id: APPLICATION }).expect(200);
    expect(again.body.data.id).toBe(conversationId);
    expect(again.body.data.other_user_id).toBe(WORKER);

    const sent = await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(EMPLOYER)}`)
      .send({ body: "Please reach by 9, pay is 500 for the shift." })
      .expect(201);
    expect(sent.body.data.mine).toBe(true);
    expect(repository.notifications).toEqual([
      { user_id: WORKER, type: "message_received" }
    ]);

    const unread = await request(app).get("/api/v1/conversations/unread-count")
      .set("Authorization", `Bearer ${token(WORKER)}`).expect(200);
    expect(unread.body.data.unread).toBe(1);

    const list = await request(app).get("/api/v1/conversations")
      .set("Authorization", `Bearer ${token(WORKER)}`).expect(200);
    expect(list.body.data[0].unread_count).toBe(1);
    expect(list.body.data[0].last_message.body).toContain("reach by 9");

    const page = await request(app)
      .get(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(WORKER)}`).expect(200);
    expect(page.body.data.messages).toHaveLength(1);
    expect(page.body.data.messages[0].mine).toBe(false);
    expect(page.body.data.next_cursor).toBeNull();

    const read = await request(app)
      .patch(`/api/v1/conversations/${conversationId}/read`)
      .set("Authorization", `Bearer ${token(WORKER)}`).expect(200);
    expect(read.body.data.updated).toBe(1);
    const after = await request(app).get("/api/v1/conversations/unread-count")
      .set("Authorization", `Bearer ${token(WORKER)}`).expect(200);
    expect(after.body.data.unread).toBe(0);
  });

  it("pre-hire pair cannot open a conversation", async () => {
    for (const status of ["applied", "shortlisted", "offered", "declined"]) {
      const { app, token } = setup(status);
      const res = await request(app).post("/api/v1/conversations")
        .set("Authorization", `Bearer ${token(WORKER)}`)
        .send({ application_id: APPLICATION }).expect(403);
      expect(res.body.error.code).toBe("MESSAGING_NOT_AVAILABLE");
    }
  });

  it("non-party cannot open, read or send", async () => {
    const { app, token } = setup();
    const conversationId = await open(app, token(WORKER));
    await request(app).post("/api/v1/conversations")
      .set("Authorization", `Bearer ${token(OUTSIDER)}`)
      .send({ application_id: APPLICATION }).expect(403);
    await request(app).get(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(OUTSIDER)}`).expect(404);
    await request(app).post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(OUTSIDER)}`)
      .send({ body: "hello" }).expect(404);
    const list = await request(app).get("/api/v1/conversations")
      .set("Authorization", `Bearer ${token(OUTSIDER)}`).expect(200);
    expect(list.body.data).toEqual([]);
  });

  it("blocked pair cannot send, either direction", async () => {
    const { app, repository, token } = setup();
    const conversationId = await open(app, token(WORKER));
    repository.blocks.add(`${WORKER}:${EMPLOYER}`);
    const res = await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(EMPLOYER)}`)
      .send({ body: "hello" }).expect(403);
    expect(res.body.error.code).toBe("BLOCKED");
    await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(WORKER)}`)
      .send({ body: "hello" }).expect(403);
  });

  it("rejects phone numbers and emails, allows pay and timings", async () => {
    const { app, token } = setup();
    const conversationId = await open(app, token(WORKER));
    for (const body of [
      "Call me on 9876543210",
      "my number is +91 98765 43210",
      "reach 098765-43210 after",
      "mail me at worker@example.com",
      "nine eight seven six five four three two one zero"
    ]) {
      const res = await request(app)
        .post(`/api/v1/conversations/${conversationId}/messages`)
        .set("Authorization", `Bearer ${token(WORKER)}`)
        .send({ body }).expect(400);
      expect(res.body.error.code).toBe("CONTACT_DETAILS_NOT_ALLOWED");
    }
    await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(WORKER)}`)
      .send({ body: "Shift 9 to 5, pay 1200, area pin 515001" }).expect(201);
  });

  it("validates body strictly", async () => {
    const { app, token } = setup();
    const conversationId = await open(app, token(WORKER));
    await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(WORKER)}`)
      .send({ body: "x".repeat(2001) }).expect(400);
    await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(WORKER)}`)
      .send({ body: "hi", extra: true }).expect(400);
    await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(WORKER)}`)
      .send({ body: "   " }).expect(400);
  });

  it("deleted accounts cannot send and cannot be messaged", async () => {
    const { app, repository, token } = setup();
    const conversationId = await open(app, token(WORKER));
    repository.deletedUserIds.add(EMPLOYER);
    await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(WORKER)}`)
      .send({ body: "hello" }).expect(409);
    await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(EMPLOYER)}`)
      .send({ body: "hello" }).expect(401);
  });

  it("pages messages with a cursor", async () => {
    const { app, token } = setup();
    const conversationId = await open(app, token(WORKER));
    for (const body of ["one", "two", "three"]) {
      await request(app)
        .post(`/api/v1/conversations/${conversationId}/messages`)
        .set("Authorization", `Bearer ${token(WORKER)}`)
        .send({ body }).expect(201);
    }
    const first = await request(app)
      .get(`/api/v1/conversations/${conversationId}/messages?limit=2`)
      .set("Authorization", `Bearer ${token(EMPLOYER)}`).expect(200);
    expect(first.body.data.messages.map(
      (m: { body: string }) => m.body)).toEqual(["two", "three"]);
    expect(first.body.data.next_cursor).toBeTruthy();
    const second = await request(app)
      .get(`/api/v1/conversations/${conversationId}/messages?limit=2` +
        `&cursor=${encodeURIComponent(first.body.data.next_cursor)}`)
      .set("Authorization", `Bearer ${token(EMPLOYER)}`).expect(200);
    expect(second.body.data.messages.map(
      (m: { body: string }) => m.body)).toEqual(["one"]);
    expect(second.body.data.next_cursor).toBeNull();
  });

  it("pages same-millisecond messages without skipping or repeating", async () => {
    const { app, repository, token } = setup();
    const conversationId = await open(app, token(WORKER));
    // All four share one millisecond; only microseconds separate them,
    // and ids run opposite to time so the id tiebreak cannot mask a
    // truncated cursor. An ISO (millisecond) cursor at "third" would
    // skip "second" on the next page.
    const baseUs = BigInt(Date.parse("2026-12-31T10:00:00.123Z")) * 1000n;
    const seeded = [
      { body: "first", offset: 0n, suffix: "04" },
      { body: "second", offset: 100n, suffix: "03" },
      { body: "third", offset: 456n, suffix: "02" },
      { body: "fourth", offset: 999n, suffix: "01" }
    ];
    for (const item of seeded) {
      repository.seedMessage({
        id: `00000000-0000-4000-8000-0000000022${item.suffix}`,
        conversation_id: conversationId, sender_id: WORKER,
        body: item.body, created_us: (baseUs + item.offset).toString()
      });
    }
    const bodies: string[] = [];
    let cursor: string | null = null;
    for (let pageNo = 0; pageNo < 3; pageNo += 1) {
      const query: string = cursor
        ? `?limit=2&cursor=${encodeURIComponent(cursor)}` : "?limit=2";
      const page = await request(app)
        .get(`/api/v1/conversations/${conversationId}/messages${query}`)
        .set("Authorization", `Bearer ${token(EMPLOYER)}`).expect(200);
      bodies.push(...page.body.data.messages.map(
        (m: { body: string }) => m.body));
      cursor = page.body.data.next_cursor;
      if (pageNo === 0) {
        // Cursor carries the exact microsecond time of "third".
        const decoded = JSON.parse(
          Buffer.from(cursor as string, "base64url").toString());
        expect(decoded.c).toBe((baseUs + 456n).toString());
      }
      if (!cursor) break;
    }
    expect(cursor).toBeNull();
    expect([...bodies].sort()).toEqual(
      ["first", "fourth", "second", "third"]);
    expect(new Set(bodies).size).toBe(4);
  });

  it("postgres cursor uses the microsecond column, not ISO time", async () => {
    const conversationId = "00000000-0000-4000-8000-000000002301";
    const createdUs = "1798765432123456";
    const queries: Array<{ text: string; params?: unknown[] }> = [];
    const run = async (text: string, params?: unknown[]) => {
      queries.push({ text, params });
      if (text.includes("FROM messages")) {
        return {
          rows: [0, 1, 2].map((n) => ({
            id: `00000000-0000-4000-8000-00000000231${n}`,
            conversation_id: conversationId, sender_id: WORKER,
            body: `m${n}`, read_at: null,
            // Millisecond-truncated display time, as node-pg + Date give.
            created_at: new Date("2026-12-31T10:00:00.123Z"),
            created_us: (BigInt(createdUs) - BigInt(n) * 100n).toString()
          }))
        };
      }
      return { rows: [{ id: WORKER }] };
    };
    const pool = {
      query: run,
      connect: async () => ({ query: run, release: () => undefined })
    } as unknown as DbPool;
    const repository = new PgMessagingRepository(pool);
    const first = await repository.listMessages(
      WORKER, conversationId, 2, null);
    expect(first.next_cursor).toBeTruthy();
    const decoded = JSON.parse(
      Buffer.from(first.next_cursor as string, "base64url").toString());
    // Oldest row on the page is m1, 100 microseconds before m0.
    expect(decoded.c).toBe((BigInt(createdUs) - 100n).toString());
    expect(decoded.i).toBe("00000000-0000-4000-8000-000000002311");
    expect(first.messages[0]).not.toHaveProperty("created_us");

    await repository.listMessages(
      WORKER, conversationId, 2, first.next_cursor);
    const messageQueries = queries.filter(
      (q) => q.text.includes("FROM messages"));
    expect(messageQueries).toHaveLength(2);
    expect(messageQueries[0].text).toContain("created_us");
    expect(messageQueries[0].text).toContain("interval '1 microsecond'");
    expect(messageQueries[1].params?.[1]).toBe(decoded.c);
    expect(messageQueries[1].params?.[2]).toBe(decoded.i);
  });

  it("rejects a malformed cursor", async () => {
    const { app, token } = setup();
    const conversationId = await open(app, token(WORKER));
    const bad = Buffer.from(JSON.stringify(
      { c: "999999999999999999999", i: "not-a-uuid" })).toString("base64url");
    await request(app)
      .get(`/api/v1/conversations/${conversationId}/messages?cursor=${bad}`)
      .set("Authorization", `Bearer ${token(WORKER)}`).expect(400);
  });


  it("postgres open and send lock the application row", async () => {
    const conversationId = "00000000-0000-4000-8000-000000002401";
    const queries: Array<{ text: string; params?: unknown[] }> = [];
    const run = async (text: string, params?: unknown[]) => {
      queries.push({ text, params });
      if (text.includes("FROM blocks")) return { rows: [] };
      if (text.includes("FROM applications a")) {
        return { rows: [{
          job_id: JOB, worker_id: WORKER, status: "hired",
          employer_id: EMPLOYER, job_title: "Shop helper",
          worker_deleted_at: null, employer_deleted_at: null
        }] };
      }
      if (text.includes("INSERT INTO conversations")) {
        return { rows: [{ id: conversationId }] };
      }
      if (text.includes("FROM conversations c")) {
        // Both the post-open listing and the send party row.
        return { rows: [{
          id: conversationId, application_id: APPLICATION, job_id: JOB,
          worker_id: WORKER, employer_id: EMPLOYER,
          created_at: new Date(), last_message_at: null,
          job_title: "Shop helper", application_status: "hired",
          other_name: null, last_body: null, unread_count: 0,
          worker_deleted_at: null, employer_deleted_at: null
        }] };
      }
      if (text.includes("INSERT INTO messages")) {
        return { rows: [{
          id: "00000000-0000-4000-8000-000000002402",
          conversation_id: conversationId, sender_id: WORKER,
          body: "hello", read_at: null,
          created_at: new Date("2026-12-31T10:00:00.000Z")
        }] };
      }
      return { rows: [{ id: WORKER }], rowCount: 1 };
    };
    const pool = {
      query: run,
      connect: async () => ({ query: run, release: () => undefined })
    } as unknown as DbPool;
    const repository = new PgMessagingRepository(pool);

    await repository.openConversation(WORKER, APPLICATION);
    const openSelect = queries.find(
      (q) => q.text.includes("FROM applications a"));
    // Serialises eligibility with outcome recording on the same row.
    expect(openSelect?.text).toContain("FOR UPDATE OF a");

    queries.length = 0;
    await repository.sendMessage(WORKER, conversationId, "hello");
    const partySelect = queries.find(
      (q) => q.text.includes("FROM conversations c"));
    expect(partySelect?.text).toContain("FOR UPDATE OF a");
    // last_message_at only ever moves forward, to the inserted
    // message's own time, never a bare now() that can go backwards
    // when concurrent sends commit out of start order.
    const update = queries.find(
      (q) => q.text.includes("UPDATE conversations"));
    expect(update?.text).toContain(
      "GREATEST(last_message_at, $2::timestamptz)");
    expect(update?.text).not.toContain("now()");
    expect(update?.params?.[0]).toBe(conversationId);
    expect((update?.params?.[1] as Date).toISOString())
      .toBe("2026-12-31T10:00:00.000Z");
  });

  it("last_message_at never moves backwards in memory twin", async () => {
    const { app, repository, token } = setup();
    const conversationId = await open(app, token(WORKER));
    const futureUs =
      (BigInt(Date.now()) + 60_000n) * 1000n;
    repository.seedMessage({
      conversation_id: conversationId, sender_id: EMPLOYER,
      body: "later", created_us: futureUs.toString()
    });
    await request(app)
      .post(`/api/v1/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token(WORKER)}`)
      .send({ body: "earlier" }).expect(201);
    const list = await request(app).get("/api/v1/conversations")
      .set("Authorization", `Bearer ${token(WORKER)}`).expect(200);
    expect(list.body.data[0].last_message.body).toBe("later");
    expect(list.body.data[0].last_message_at)
      .toBe(new Date(Number(futureUs / 1000n)).toISOString());
  });

  it("contact filter unit checks", () => {
    expect(containsContactInfo("pay 500 at 6pm")).toBe(false);
    expect(containsContactInfo("order 123456")).toBe(false);
    expect(containsContactInfo("98765 43210")).toBe(true);
    expect(containsContactInfo("a@b.co")).toBe(true);
  });
});
