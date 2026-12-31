-- Category label backfill: rows written before normalisation may
-- hold a display label ("Shop helper", "Cooking / Kitchen") instead
-- of the canonical slug. The API already normalises on read, write
-- and filter, so this only cleans the stored values; behaviour is
-- correct with or without it. Mapping mirrors
-- src/modules/jobs/categories.ts (keep the two in sync).

UPDATE jobs
SET category = CASE slugified
  WHEN 'cooking_kitchen' THEN 'cooking'
  WHEN 'kitchen' THEN 'cooking'
  WHEN 'cafe' THEN 'cooking'
  WHEN 'retail' THEN 'shop_helper'
  WHEN 'office_help' THEN 'shop_helper'
  WHEN 'farm_work' THEN 'farm'
  WHEN 'construction_helper' THEN 'construction'
  WHEN 'events' THEN 'event'
  WHEN 'event_help' THEN 'event'
  WHEN 'care_help' THEN 'care'
  ELSE slugified
END
FROM (
  SELECT id,
    trim(regexp_replace(lower(category), '[^a-z0-9]+', '_', 'g'), '_')
      AS slugified
  FROM jobs
) AS s
WHERE jobs.id = s.id
  AND s.slugified <> ''
  AND jobs.category <> CASE s.slugified
    WHEN 'cooking_kitchen' THEN 'cooking'
    WHEN 'kitchen' THEN 'cooking'
    WHEN 'cafe' THEN 'cooking'
    WHEN 'retail' THEN 'shop_helper'
    WHEN 'office_help' THEN 'shop_helper'
    WHEN 'farm_work' THEN 'farm'
    WHEN 'construction_helper' THEN 'construction'
    WHEN 'events' THEN 'event'
    WHEN 'event_help' THEN 'event'
    WHEN 'care_help' THEN 'care'
    ELSE s.slugified
  END;

-- Idempotent: re-running updates zero rows once labels are gone.
-- Run on both databases (primary and fallback Postgres), after
-- 0018, and record it in schema_migrations before merging.
