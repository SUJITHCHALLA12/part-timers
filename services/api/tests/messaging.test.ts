import request from "supertest";
import { createApp } from "../src/app";
import { signAccessToken } from "../src/modules/auth/tokens";
import {
  containsContactInfo, MemoryMessagingRepository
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

  it("contact filter unit checks", () => {
    expect(containsContactInfo("pay 500 at 6pm")).toBe(false);
    expect(containsContactInfo("order 123456")).toBe(false);
    expect(containsContactInfo("98765 43210")).toBe(true);
    expect(containsContactInfo("a@b.co")).toBe(true);
  });
});
