-- Media library on Cloudflare R2, desktop releases, security, subscriptions and guest referrals.

CREATE TABLE IF NOT EXISTS files (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope         text NOT NULL DEFAULT 'restaurant' CHECK (scope IN ('restaurant','platform')),
  restaurant_id uuid REFERENCES restaurants(id) ON DELETE CASCADE,
  key           text NOT NULL UNIQUE,
  name          text NOT NULL DEFAULT '',
  mime          text NOT NULL DEFAULT 'application/octet-stream',
  bytes         bigint NOT NULL DEFAULT 0,
  kind          text NOT NULL DEFAULT 'other',
  folder        text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready')),
  created_by    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS files_owner_idx ON files(scope, restaurant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_releases (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version     text NOT NULL UNIQUE,
  title       text NOT NULL DEFAULT '',
  notes       text NOT NULL DEFAULT '',
  features    jsonb NOT NULL DEFAULT '[]',
  fixes       jsonb NOT NULL DEFAULT '[]',
  file_id     uuid REFERENCES files(id) ON DELETE SET NULL,
  file_name   text NOT NULL DEFAULT '',
  bytes       bigint NOT NULL DEFAULT 0,
  sha512      text NOT NULL DEFAULT '',
  mandatory   boolean NOT NULL DEFAULT false,
  enforce_at  timestamptz,
  min_version text,
  release_at  timestamptz,
  target      text NOT NULL DEFAULT 'all' CHECK (target IN ('all','selected')),
  outlets     uuid[] NOT NULL DEFAULT '{}',
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live','paused','rolled_back')),
  created_by  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS devices (
  id            text PRIMARY KEY,
  restaurant_id uuid REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id     uuid,
  name          text NOT NULL DEFAULT '',
  platform      text NOT NULL DEFAULT '',
  app_version   text,
  update_status text,
  update_error  text,
  update_version text,
  ip            text,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','blocked')),
  first_seen    timestamptz NOT NULL DEFAULT now(),
  last_seen     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS devices_restaurant_idx ON devices(restaurant_id, last_seen DESC);

CREATE TABLE IF NOT EXISTS login_events (
  id            bigserial PRIMARY KEY,
  kind          text NOT NULL,
  who           text NOT NULL DEFAULT '',
  subject_id    uuid,
  restaurant_id uuid,
  ip            text,
  user_agent    text,
  ok            boolean NOT NULL,
  reason        text,
  at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_events_at_idx ON login_events(at DESC);
CREATE INDEX IF NOT EXISTS login_events_subject_idx ON login_events(subject_id, at DESC);

CREATE TABLE IF NOT EXISTS blocked_ips (
  ip         text PRIMARY KEY,
  note       text NOT NULL DEFAULT '',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS must_reset_password boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_logins integer NOT NULL DEFAULT 0;

-- Subscriptions
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS custom_price integer;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS paused_at timestamptz;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS auto_renew boolean NOT NULL DEFAULT true;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS promo_until timestamptz;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS promo_plan text;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS coupon text;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS addons text[] NOT NULL DEFAULT '{}';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS invoice_no text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS coupon text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS discount integer NOT NULL DEFAULT 0;
CREATE SEQUENCE IF NOT EXISTS invoice_no_seq START 1001;

CREATE TABLE IF NOT EXISTS coupons (
  code       text PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('percent','flat','days')),
  value      integer NOT NULL CHECK (value > 0),
  plans      text[] NOT NULL DEFAULT '{}',
  max_uses   integer,
  used       integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  active     boolean NOT NULL DEFAULT true,
  note       text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscription_events (
  id            bigserial PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  kind          text NOT NULL,
  detail        jsonb NOT NULL DEFAULT '{}',
  by_name       text,
  at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscription_events_idx ON subscription_events(restaurant_id, at DESC);
CREATE INDEX IF NOT EXISTS subscription_events_kind_idx ON subscription_events(kind, at DESC);

-- Guest referrals
ALTER TABLE guests ADD COLUMN IF NOT EXISTS ref_code text;
CREATE UNIQUE INDEX IF NOT EXISTS guests_ref_code_uq ON guests(restaurant_id, ref_code) WHERE ref_code IS NOT NULL;
CREATE TABLE IF NOT EXISTS guest_referrals (
  restaurant_id  uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  friend_phone   text NOT NULL,
  referrer_phone text NOT NULL,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','rewarded','rejected')),
  reason         text,
  ip             text,
  bill_ref       text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  rewarded_at    timestamptz,
  PRIMARY KEY (restaurant_id, friend_phone)
);
CREATE INDEX IF NOT EXISTS guest_referrals_referrer_idx ON guest_referrals(restaurant_id, referrer_phone);
