import { readFileSync } from "node:fs";
import path from "node:path";
import { categoryMatchKeys, normalizeCategory } from
  "../src/modules/jobs/categories";

const sql = readFileSync(
  path.join(__dirname, "../migrations/0019_category_backfill.sql"), "utf8");

describe("migration 0019 category backfill", () => {
  it("maps every legacy alias key to its canonical slug", () => {
    for (const label of [
      "Shop helper", "Cooking / Kitchen", "Events", "Farm work",
      "Construction helper", "Event help", "Cafe", "Office help",
      "Care help"
    ]) {
      const slug = normalizeCategory(label);
      for (const key of categoryMatchKeys(label)) {
        if (key !== slug) {
          expect(sql).toContain(`WHEN '${key}' THEN '${slug}'`);
        }
      }
    }
  });

  it("is idempotent and touches only the jobs category column", () => {
    expect(sql).toContain("UPDATE jobs");
    expect(sql).toContain("jobs.category <>");
    expect(sql).not.toMatch(/DELETE|DROP|TRUNCATE/i);
  });
});
