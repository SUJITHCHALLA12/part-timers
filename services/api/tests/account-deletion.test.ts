import request from "supertest";
import { createApp } from "../src/app";
import type { DbPool } from "../src/db";
import { MemoryAuthRepository, PgAuthRepository } from "../src/modules/auth/auth.repository";
import { signAccessToken } from "../src/modules/auth/tokens";

const USER = "00000000-0000-4000-8000-000000000801";
const SECRET = "account-deletion-test-secret-32-chars";

function fakePool(exists: boolean) {
  const queries: string[] = [];
  const run = async (text: string) => {
    queries.push(text);
    if (text.includes("FOR UPDATE")) return { rows: exists ? [{ id: USER }] : [] };
    return { rows: [] };
  };
  const pool = { query: run, connect: async () => ({ query: run, release: () => undefined }) };
  return { pool: pool as unknown as DbPool, queries };
}

describe("account deletion", () => {
  it("scrubs PII, closes jobs, withdraws applications, revokes sessions", async () => {
    const { pool, queries } = fakePool(true);
    await expect(new PgAuthRepository(pool).deleteAccount(USER)).resolves.toBe(true);
    const sql = queries.join("\n");
    expect(sql).toContain("phone_e164 = 'deleted:' || id::text");
    expect(sql).toContain("display_name = NULL");
    expect(sql).toContain("UPDATE jobs SET status = 'closed'");
    expect(sql).toContain("status = 'withdrawn'");
    expect(sql).toContain("UPDATE refresh_tokens SET revoked_at");
    expect(sql).toContain("DELETE FROM webauthn_credentials");
    expect(sql).toContain("DELETE FROM worker_profiles");
    expect(sql).not.toContain("DELETE FROM reports");
  });

  it("second delete fails instead of resurrecting", async () => {
    const { pool } = fakePool(false);
    await expect(new PgAuthRepository(pool).deleteAccount(USER)).resolves.toBe(false);
  });

  it("route requires auth and typed confirmation", async () => {
    const repository = new MemoryAuthRepository();
    const user = await repository.upsertUserByPhone("+919999999999");
    const app = createApp(
      { nodeEnv: "test" as const, port: 3000, corsOrigins: [], jwtSecret: SECRET },
      undefined,
      { authRepository: repository }
    );
    const token = signAccessToken(
      { id: user.id, role: "worker", displayName: null, area: null }, SECRET);

    await request(app).delete("/api/v1/auth/me").send({ confirm: "DELETE" }).expect(401);
    await request(app).delete("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`).send({ confirm: "yes" }).expect(400);
    await request(app).delete("/api/v1/auth/me")
      .set("Authorization", `Bearer ${token}`).send({ confirm: "DELETE" }).expect(204);
    await expect(repository.getUserById(user.id)).resolves.toBeNull();
    // Same phone signs up as a fresh account, not the deleted one.
    const again = await repository.upsertUserByPhone("+919999999999");
    expect(again.id).not.toBe(user.id);
  });
});
