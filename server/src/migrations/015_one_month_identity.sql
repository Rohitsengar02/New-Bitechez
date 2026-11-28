-- One-month pass: a restaurant can buy 1 month once (₹600 by default, set in Admin › Plans), before its first
-- 12-month plan. After that only 12+ month terms are offered.
UPDATE platform_settings SET value = value || '{"oneMonth":{"enabled":true,"price":600}}'::jsonb
WHERE key = 'planTerms' AND NOT (value ? 'oneMonth');

-- Stops the same owner from opening new accounts for another free trial or one-month pass:
-- GSTIN, PAN, FSSAI, mobile and email (Gmail dots and +tags ignored) can only belong to one restaurant.
CREATE OR REPLACE FUNCTION bc_email_canon(e text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN split_part(lower(trim(e)), '@', 2) IN ('gmail.com', 'googlemail.com')
      THEN replace(split_part(split_part(lower(trim(e)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    ELSE split_part(split_part(lower(trim(e)), '@', 1), '+', 1) || '@' || split_part(lower(trim(e)), '@', 2)
  END
$$;

CREATE INDEX IF NOT EXISTS users_email_canon_idx ON users (bc_email_canon(email)) WHERE email IS NOT NULL AND email <> '';
CREATE INDEX IF NOT EXISTS restaurants_gstin_idx ON restaurants ((upper(business->>'gstin'))) WHERE coalesce(business->>'gstin', '') <> '';
CREATE INDEX IF NOT EXISTS restaurants_pan_idx ON restaurants ((upper(business->>'pan'))) WHERE coalesce(business->>'pan', '') <> '';
CREATE INDEX IF NOT EXISTS restaurants_fssai_idx ON restaurants ((business->>'fssai')) WHERE coalesce(business->>'fssai', '') <> '';

-- Deleted accounts keep one-way hashes of the owner's details, so deleting and signing up again gives no new trial.
ALTER TABLE deleted_accounts ADD COLUMN IF NOT EXISTS ids_sha text[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS deleted_accounts_ids_idx ON deleted_accounts USING gin (ids_sha);

-- Set when a sign-up matches a deleted account: no free trial and no one-month pass.
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS repeat_signup boolean NOT NULL DEFAULT false;
