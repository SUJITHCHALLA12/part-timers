/**
 * One category taxonomy for jobs and worker profiles.
 *
 * Profiles store slugs (shop_helper); older web/mobile job forms sent
 * display labels ("Shop helper", "Cooking / Kitchen", "Events"), so
 * category filtering and profile matching silently missed. The API
 * normalises every known label/alias to its slug on write and on
 * filter; unknown categories are kept as a slugified value rather
 * than rejected, so a genuinely new category still works.
 */
export const WORK_CATEGORIES = [
  "delivery", "cleaning", "cooking", "shop_helper", "tutoring", "farm",
  "construction", "event", "driving", "care", "other"
] as const;

const ALIASES: Record<string, string> = {
  delivery: "delivery",
  cleaning: "cleaning",
  cooking: "cooking",
  cooking_kitchen: "cooking",
  kitchen: "cooking",
  cafe: "cooking",
  shop_helper: "shop_helper",
  retail: "shop_helper",
  office_help: "shop_helper",
  tutoring: "tutoring",
  farm: "farm",
  farm_work: "farm",
  construction: "construction",
  construction_helper: "construction",
  event: "event",
  events: "event",
  event_help: "event",
  driving: "driving",
  care: "care",
  care_help: "care",
  other: "other"
};

export function normalizeCategory(raw: string): string {
  const slug = raw.trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return ALIASES[slug] ?? slug;
}

/**
 * Every slugified stored value that means the same category as `raw`:
 * the canonical slug plus each known alias key. Rows written before
 * normalisation may still hold a display label ("Shop helper",
 * "Cooking / Kitchen"); slugifying the stored value in SQL and
 * matching against these keys finds them until a data backfill runs.
 */
export function categoryMatchKeys(raw: string): string[] {
  const slug = normalizeCategory(raw);
  const keys = Object.keys(ALIASES).filter((key) => ALIASES[key] === slug);
  return keys.includes(slug) ? keys : [slug, ...keys];
}
