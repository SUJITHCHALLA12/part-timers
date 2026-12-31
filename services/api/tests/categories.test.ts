import { categoryMatchKeys, normalizeCategory, WORK_CATEGORIES } from "../src/modules/jobs/categories";

describe("category taxonomy", () => {
  it("normalises display labels from web/mobile forms to profile slugs", () => {
    expect(normalizeCategory("Shop helper")).toBe("shop_helper");
    expect(normalizeCategory("Cooking / Kitchen")).toBe("cooking");
    expect(normalizeCategory("Farm work")).toBe("farm");
    expect(normalizeCategory("Construction helper")).toBe("construction");
    expect(normalizeCategory("Event help")).toBe("event");
    expect(normalizeCategory("Events")).toBe("event");
    expect(normalizeCategory("Cafe")).toBe("cooking");
    expect(normalizeCategory("Office help")).toBe("shop_helper");
    expect(normalizeCategory("Delivery")).toBe("delivery");
  });

  it("keeps slugs and slugifies unknown categories instead of rejecting", () => {
    for (const slug of WORK_CATEGORIES) {
      expect(normalizeCategory(slug)).toBe(slug);
    }
    expect(normalizeCategory("Pet Sitting")).toBe("pet_sitting");
    expect(normalizeCategory("  Tutoring  ")).toBe("tutoring");
  });

  it("match keys cover the slug and every legacy label alias", () => {
    expect(categoryMatchKeys("Shop helper")).toEqual(
      expect.arrayContaining(["shop_helper", "retail", "office_help"]));
    expect(categoryMatchKeys("cooking")).toEqual(
      expect.arrayContaining(["cooking", "cooking_kitchen", "kitchen", "cafe"]));
    expect(categoryMatchKeys("Pet Sitting")).toEqual(["pet_sitting"]);
  });
});
