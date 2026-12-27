import { Pool } from "pg";
import { runMigrations } from "../src/migrate";
import { PgJobsRepository } from "../src/modules/jobs/jobs.repository";
import { runSeed } from "../src/seed";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const describeDb = testDatabaseUrl ? describe : describe.skip;

describeDb("postgres/postgis integration", () => {
  const url = testDatabaseUrl as string;

  beforeAll(async () => {
    await runMigrations(url);
    await runSeed(url);
  });

  it("creates the GiST index on jobs.location", async () => {
    const pool = new Pool({ connectionString: url });
    try {
      const res = await pool.query(
        "SELECT indexdef FROM pg_indexes WHERE indexname = 'jobs_location_gist'");
      expect(res.rowCount).toBe(1);
      expect(String(res.rows[0].indexdef)).toMatch(/gist/i);
    } finally { await pool.end(); }
  });

  it("nearby search returns inside-radius jobs ordered by distance, excludes outside", async () => {
    const pool = new Pool({ connectionString: url });
    try {
      const repo = new PgJobsRepository(pool);
      const { jobs } = await repo.listGuestJobs({
        lat: 14.9100, lng: 78.0130, radiusM: 5000, limit: 20
      });
      const titles = jobs.map((j) => j.title);
      expect(titles).toContain("Evening shop helper");
      expect(titles).not.toContain("Warehouse packing");
      const distances = jobs.map((j) => j.distance_m ?? 0);
      expect([...distances].sort((a, b) => a - b)).toEqual(distances);
      for (const job of jobs) {
        expect(job).not.toHaveProperty("phone_e164");
        expect(job.distance_m === null || job.distance_m % 100 === 0).toBe(true);
      }
    } finally { await pool.end(); }
  });
});
