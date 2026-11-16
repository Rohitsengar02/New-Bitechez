-- When an owner deletes their account, everything of the restaurant is removed.
-- Only this minimal record stays, as Indian tax law needs paid subscription invoices kept for 8 years.
CREATE TABLE IF NOT EXISTS deleted_accounts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id  uuid NOT NULL,
  restaurant     text NOT NULL,
  owner_email_sha text NOT NULL,
  reason         text NOT NULL DEFAULT '',
  invoices       jsonb NOT NULL DEFAULT '[]',
  deleted_at     timestamptz NOT NULL DEFAULT now()
);
