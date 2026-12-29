import request from "supertest";
import { createApp } from "../src/app";
import { signAccessToken } from "../src/modules/auth/tokens";
import type {
  EmployerProfileRecord, ProfilesV1Repository, WorkerProfileRecord
} from "../src/modules/profiles/profiles-v1.repository";

const SECRET = "profiles-v1-test-secret-at-least-32-chars";
const WORKER = "00000000-0000-4000-8000-000000000501";
const EMPLOYER = "00000000-0000-4000-8000-000000000502";
const APPLICATION = "00000000-0000-4000-8000-000000000503";
const config = { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET };
const token = (id: string, role: "worker" | "employer") =>
  signAccessToken({ id, role, displayName: null, area: null }, SECRET);

// Internal records deliberately carry private columns; the routes'
// allowlists must strip them from every response.
const workerRecord: WorkerProfileRecord = {
  user_id: WORKER, display_name: "Ananya Reddy", locality: "Old Town",
  pincode: "515411", travel_radius_km: 5, categories: ["cleaning", "cooking"],
  languages: ["telugu"], skills: ["deep cleaning"], experience_level: "some",
  about: "Careful and punctual.", education: "Intermediate",
  expected_daily_pay_paise: 50000, has_two_wheeler: true,
  has_smartphone: true, has_driving_licence: null,
  availability: [{ weekday: 0, slot: "morning" }],
  phone_e164: "+919999999999", rating_avg: 4.5, rating_count: 3
};
const employerRecord: EmployerProfileRecord = {
  user_id: EMPLOYER, employer_type: "business", public_name: "Fresh Mart",
  business_category: "grocery", locality: "Main Road",
  contact_person_name: "Ravi Kumar", about: "Small grocery store.",
  safety_declaration_at: "2026-12-29T00:00:00.000Z",
  phone_e164: "+918888888888", rating_avg: null, rating_count: 0
};

function fakeRepository(): ProfilesV1Repository & { reports: unknown[]; blocks: string[] } {
  const state = {
    reports: [] as unknown[], blocks: [] as string[],
    worker: null as WorkerProfileRecord | null,
    employer: null as EmployerProfileRecord | null
  };
  return {
    reports: state.reports, blocks: state.blocks,
    async getQuickStart() {
      return { display_name: null, intent: "work" as const, adult_confirmed: false,
        preferred_language: null, area: null, complete: false };
    },
    async putQuickStart(_id, input) {
      return { display_name: input.display_name, intent: input.intent,
        adult_confirmed: true, preferred_language: input.preferred_language,
        area: input.area, complete: true };
    },
    async getWorkerProfile() { return state.worker; },
    async putWorkerProfile(_id, input) {
      state.worker = { ...workerRecord, ...input,
        display_name: input.display_name ?? workerRecord.display_name,
        availability: state.worker?.availability ?? [] };
      return state.worker;
    },
    async putAvailability(_id, slots) {
      if (state.worker) state.worker.availability = slots;
      else state.worker = { ...workerRecord, availability: slots };
      return slots;
    },
    async getEmployerProfile() { return state.employer; },
    async putEmployerProfile(_id, input) {
      const { safety_declaration, ...rest } = input;
      state.employer = { ...employerRecord, ...rest,
        safety_declaration_at: safety_declaration ? "2026-12-29T00:00:00.000Z" : null };
      return state.employer;
    },
    async getApplicationWorkerProfile() { return workerRecord; },
    async getPublicEmployerProfile() { return employerRecord; },
    async createReport(_id, input) {
      state.reports.push(input);
      return { id: "00000000-0000-4000-8000-000000000504", status: "open" };
    },
    async blockUser(_id, blockedId) { state.blocks.push(blockedId); },
    async unblockUser() { state.blocks.length = 0; },
    async listBlocks() {
      return state.blocks.map((user_id) => ({ user_id, first_name: "Ananya" }));
    },
    async putPhoto() { return { updated_at: "2026-12-29T00:00:00.000Z" }; },
    async deletePhoto() { return true; },
    async getPhoto() { return null; },
    async canViewWorkerPhoto() { return false; }
  };
}

const app = () => {
  const repository = fakeRepository();
  return { repository, server: createApp(config, undefined,
    { profilesV1Repository: repository }) };
};

describe("profiles v1", () => {
  it("requires auth on every profile route", async () => {
    const { server } = app();
    for (const path of ["/api/v1/me/worker-profile", "/api/v1/me/employer-profile",
      `/api/v1/applications/${APPLICATION}/worker-profile`,
      `/api/v1/employers/${EMPLOYER}`, "/api/v1/me/blocks"]) {
      expect((await request(server).get(path)).status).toBe(401);
    }
    expect((await request(server).post("/api/v1/reports").send({})).status).toBe(401);
  });

  it("quick start needs 18+ confirmation and rejects unknown fields", async () => {
    const { server } = app();
    const auth = { Authorization: `Bearer ${token(WORKER, "worker")}` };
    const underAge = await request(server).put("/api/v1/me/quick-start").set(auth)
      .send({ display_name: "Ananya", intent: "work", adult_confirmed: false,
        preferred_language: "telugu", area: "Old Town" });
    expect(underAge.status).toBe(400);
    const withIdNumber = await request(server).put("/api/v1/me/quick-start").set(auth)
      .send({ display_name: "Ananya", intent: "work", adult_confirmed: true,
        preferred_language: "telugu", area: "Old Town", aadhaar: "123412341234" });
    expect(withIdNumber.status).toBe(400);
    const ok = await request(server).put("/api/v1/me/quick-start").set(auth)
      .send({ display_name: "Ananya", intent: "both", adult_confirmed: true,
        preferred_language: "telugu", area: "Old Town" });
    expect(ok.status).toBe(200);
    expect(ok.body.data.complete).toBe(true);
  });

  it("worker profile validates categories, about length and licence condition", async () => {
    const { server } = app();
    const auth = { Authorization: `Bearer ${token(WORKER, "worker")}` };
    const base = { locality: "Old Town", pincode: "515411",
      categories: ["cleaning"], languages: ["telugu"], experience_level: "some" };
    expect((await request(server).put("/api/v1/me/worker-profile").set(auth)
      .send({ ...base, categories: ["a", "b", "c", "d", "e", "f"] })).status).toBe(400);
    expect((await request(server).put("/api/v1/me/worker-profile").set(auth)
      .send({ ...base, about: "x".repeat(161) })).status).toBe(400);
    expect((await request(server).put("/api/v1/me/worker-profile").set(auth)
      .send({ ...base, has_driving_licence: true })).status).toBe(400);
    expect((await request(server).put("/api/v1/me/worker-profile").set(auth)
      .send({ ...base, caste: "x" })).status).toBe(400);
    const saved = await request(server).put("/api/v1/me/worker-profile").set(auth)
      .send(base);
    expect(saved.status).toBe(200);
    expect(saved.body.data.travel_radius_km).toBe(5);
    expect(saved.body.data).not.toHaveProperty("phone_e164");
    // Not apply-ready until availability is set.
    expect(saved.body.data.apply_ready).toBe(false);
    const availability = await request(server).put("/api/v1/me/availability").set(auth)
      .send({ slots: [{ weekday: 0, slot: "morning" }, { weekday: 5, slot: "evening" }] });
    expect(availability.status).toBe(200);
    expect(availability.body.data.apply_ready).toBe(true);
    const duplicate = await request(server).put("/api/v1/me/availability").set(auth)
      .send({ slots: [{ weekday: 0, slot: "morning" }, { weekday: 0, slot: "morning" }] });
    expect(duplicate.status).toBe(400);
  });

  it("applicant profile is an allowlist: no phone, last name or pincode", async () => {
    const { server } = app();
    const res = await request(server)
      .get(`/api/v1/applications/${APPLICATION}/worker-profile`)
      .set({ Authorization: `Bearer ${token(EMPLOYER, "employer")}` });
    expect(res.status).toBe(200);
    expect(res.body.data.first_name).toBe("Ananya");
    expect(res.body.data.locality).toBe("Old Town");
    const body = JSON.stringify(res.body);
    expect(body).not.toContain("9999999999");
    expect(body).not.toContain("Reddy");
    expect(body).not.toContain("515411");
    for (const forbidden of ["phone", "phone_e164", "pincode", "display_name",
      "lat", "lng", "location", "address"]) {
      expect(res.body.data).not.toHaveProperty(forbidden);
    }
  });

  it("public employer profile hides phone and contact last name", async () => {
    const { server } = app();
    const res = await request(server).get(`/api/v1/employers/${EMPLOYER}`)
      .set({ Authorization: `Bearer ${token(WORKER, "worker")}` });
    expect(res.status).toBe(200);
    expect(res.body.data.public_name).toBe("Fresh Mart");
    expect(res.body.data.contact_first_name).toBe("Ravi");
    const body = JSON.stringify(res.body);
    expect(body).not.toContain("8888888888");
    expect(body).not.toContain("Kumar");
    expect(res.body.data).not.toHaveProperty("phone_e164");
    expect(res.body.data).not.toHaveProperty("contact_person_name");
  });

  it("employer profile is post-ready only with the safety declaration", async () => {
    const { server } = app();
    const auth = { Authorization: `Bearer ${token(EMPLOYER, "employer")}` };
    const draft = await request(server).put("/api/v1/me/employer-profile").set(auth)
      .send({ employer_type: "household", public_name: "Meena's home",
        locality: "Lake View", safety_declaration: false });
    expect(draft.body.data.post_ready).toBe(false);
    const ready = await request(server).put("/api/v1/me/employer-profile").set(auth)
      .send({ employer_type: "household", public_name: "Meena's home",
        locality: "Lake View", safety_declaration: true });
    expect(ready.body.data.post_ready).toBe(true);
  });

  it("reports and blocks reject self-targeting and record basics", async () => {
    const { server, repository } = app();
    const auth = { Authorization: `Bearer ${token(WORKER, "worker")}` };
    expect((await request(server).post("/api/v1/reports").set(auth)
      .send({ reported_user_id: WORKER, reason: "spam" })).status).toBe(400);
    expect((await request(server).post("/api/v1/reports").set(auth)
      .send({ reason: "spam" })).status).toBe(400);
    const report = await request(server).post("/api/v1/reports").set(auth)
      .send({ reported_user_id: EMPLOYER, reason: "safety", details: "Asked for money" });
    expect(report.status).toBe(201);
    expect(repository.reports).toHaveLength(1);
    expect((await request(server).post(`/api/v1/blocks/${WORKER}`).set(auth)).status)
      .toBe(400);
    expect((await request(server).post(`/api/v1/blocks/${EMPLOYER}`).set(auth)).status)
      .toBe(201);
    const blocks = await request(server).get("/api/v1/me/blocks").set(auth);
    expect(blocks.body.data).toEqual([{ user_id: EMPLOYER, first_name: "Ananya" }]);
    expect((await request(server).delete(`/api/v1/blocks/${EMPLOYER}`).set(auth)).status)
      .toBe(200);
  });
});
