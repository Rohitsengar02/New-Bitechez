-- BiteChez cloud schema v1

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE plans (
  id            text PRIMARY KEY,
  name          text NOT NULL,
  blurb         text NOT NULL DEFAULT '',
  tag           text,
  price_monthly integer NOT NULL DEFAULT 0 CHECK (price_monthly >= 0),
  price_yearly  integer NOT NULL DEFAULT 0 CHECK (price_yearly >= 0),
  currency      text NOT NULL DEFAULT 'INR',
  features      jsonb NOT NULL DEFAULT '[]',
  -- outlets, counters, staff (null = unlimited), waMessages (per month, 0 = none), qrOrdering, aggregators, inventory, crm, kds, ai
  limits        jsonb NOT NULL DEFAULT '{}',
  is_public     boolean NOT NULL DEFAULT true,
  archived      boolean NOT NULL DEFAULT false,
  sort          integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE restaurants (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name               text NOT NULL,
  type               text NOT NULL DEFAULT 'Casual dining',
  cuisines           text[] NOT NULL DEFAULT '{}',
  seats              integer NOT NULL DEFAULT 0,
  address            text NOT NULL DEFAULT '',
  city               text NOT NULL DEFAULT '',
  state              text NOT NULL DEFAULT '',
  pincode            text NOT NULL DEFAULT '',
  business           jsonb NOT NULL DEFAULT '{}',
  setup              jsonb NOT NULL DEFAULT '{}',
  status             text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','active','past_due','suspended','cancelled')),
  suspend_reason     text,
  plan_id            text NOT NULL REFERENCES plans(id),
  billing_cycle      text NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly','yearly')),
  trial_ends_at      timestamptz,
  current_period_end timestamptz,
  wa_quota_override  integer,
  notes              text NOT NULL DEFAULT '',
  marketing          boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX restaurants_status_idx ON restaurants(status);
CREATE INDEX restaurants_plan_idx ON restaurants(plan_id);
CREATE INDEX restaurants_created_idx ON restaurants(created_at DESC);

CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id   uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name            text NOT NULL,
  email           text NOT NULL,
  mobile          text NOT NULL,
  password_hash   text NOT NULL,
  role            text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','manager')),
  pin_hash        text,
  mobile_verified boolean NOT NULL DEFAULT false,
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_uq ON users(lower(email));
CREATE UNIQUE INDEX users_mobile_uq ON users(mobile);
CREATE INDEX users_restaurant_idx ON users(restaurant_id);

CREATE TABLE outlets (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id  uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name           text NOT NULL,
  area           text NOT NULL DEFAULT '',
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  suspend_reason text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outlets_restaurant_idx ON outlets(restaurant_id);

CREATE TABLE admins (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  email         text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL DEFAULT 'support' CHECK (role IN ('owner','manager','support','viewer')),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX admins_email_uq ON admins(lower(email));

CREATE TABLE sessions (
  id          text PRIMARY KEY,            -- sha256 of the bearer token
  kind        text NOT NULL CHECK (kind IN ('user','admin')),
  subject_id  uuid NOT NULL,
  ip          text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX sessions_subject_idx ON sessions(subject_id);

-- Offline-first sync: every record of the POS stores, keyed per outlet.
CREATE SEQUENCE sync_rev_seq;
CREATE TABLE sync_docs (
  outlet_id   uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  store       text NOT NULL,
  coll        text NOT NULL,
  doc_id      text NOT NULL,
  data        jsonb,
  deleted     boolean NOT NULL DEFAULT false,
  rev         bigint NOT NULL DEFAULT nextval('sync_rev_seq'),
  device      text,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (outlet_id, store, coll, doc_id)
);
CREATE INDEX sync_docs_rev_idx ON sync_docs(outlet_id, rev);
CREATE INDEX sync_orders_paid_idx ON sync_docs (outlet_id, ((data->>'paidAt')::bigint)) WHERE store = 'pos' AND coll = 'orders';

CREATE TABLE wa_sessions (
  owner_key        text PRIMARY KEY,       -- restaurant uuid, or 'platform' for the BiteChez OTP number
  restaurant_id    uuid REFERENCES restaurants(id) ON DELETE CASCADE,
  openwa_id        text,
  openwa_name      text NOT NULL,
  status           text NOT NULL DEFAULT 'created',
  phone            text,
  push_name        text,
  connected_at     timestamptz,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wa_messages (
  id            bigserial PRIMARY KEY,
  owner_key     text NOT NULL,
  restaurant_id uuid REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id     uuid,
  to_phone      text NOT NULL,
  body          text NOT NULL,
  kind          text NOT NULL DEFAULT 'automation',
  ref           text,
  status        text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','blocked')),
  error         text,
  attempts      integer NOT NULL DEFAULT 0,
  openwa_msg_id text,
  send_after    timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  sent_at       timestamptz
);
CREATE INDEX wa_messages_queue_idx ON wa_messages(status, send_after) WHERE status IN ('queued','sending');
CREATE INDEX wa_messages_restaurant_idx ON wa_messages(restaurant_id, created_at DESC);
CREATE UNIQUE INDEX wa_messages_ref_uq ON wa_messages(owner_key, ref) WHERE ref IS NOT NULL;

CREATE TABLE payments (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id       uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  plan_id             text NOT NULL REFERENCES plans(id),
  cycle               text NOT NULL CHECK (cycle IN ('monthly','yearly')),
  amount              integer NOT NULL,       -- rupees, GST inclusive
  currency            text NOT NULL DEFAULT 'INR',
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','refunded')),
  method              text NOT NULL DEFAULT 'razorpay',
  razorpay_order_id   text UNIQUE,
  razorpay_payment_id text,
  period_start        timestamptz,
  period_end          timestamptz,
  note                text NOT NULL DEFAULT '',
  created_by          text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  paid_at             timestamptz
);
CREATE INDEX payments_restaurant_idx ON payments(restaurant_id, created_at DESC);
CREATE INDEX payments_paid_idx ON payments(paid_at) WHERE status = 'paid';

CREATE TABLE audit_log (
  id            bigserial PRIMARY KEY,
  actor_type    text NOT NULL,
  actor_id      text,
  actor_name    text,
  restaurant_id uuid,
  action        text NOT NULL,
  target        text,
  detail        jsonb NOT NULL DEFAULT '{}',
  ip            text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_created_idx ON audit_log(created_at DESC);
CREATE INDEX audit_restaurant_idx ON audit_log(restaurant_id, created_at DESC);

CREATE TABLE platform_settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

INSERT INTO plans (id, name, blurb, tag, price_monthly, price_yearly, features, limits, sort) VALUES
 ('starter', 'Starter', 'For a single counter getting started', NULL, 0, 0,
  '["1 outlet, 1 billing counter","Billing, KOT and tables","GST bills and daily Z-report","Works offline","Email support"]',
  '{"outlets":1,"counters":1,"staff":5,"waMessages":0,"qrOrdering":false,"aggregators":false,"inventory":false,"crm":false,"kds":false,"ai":false}', 1),
 ('growth', 'Growth', 'For busy restaurants and cafes', 'Most popular', 999, 9990,
  '["Everything in Starter","Unlimited counters and captain app","QR table ordering","Swiggy and Zomato orders","Inventory, recipes and food cost","CRM, loyalty and WhatsApp bills"]',
  '{"outlets":1,"counters":null,"staff":25,"waMessages":1000,"qrOrdering":true,"aggregators":true,"inventory":true,"crm":true,"kds":false,"ai":false}', 2),
 ('pro', 'Pro', 'For chains and multi-outlet brands', NULL, 2499, 24990,
  '["Everything in Growth","Multi-outlet and central menu","Kitchen display for every station","AI menu and stock insights","Staff roles, approvals and audit","Priority phone support"]',
  '{"outlets":5,"counters":null,"staff":null,"waMessages":5000,"qrOrdering":true,"aggregators":true,"inventory":true,"crm":true,"kds":true,"ai":true}', 3);

INSERT INTO platform_settings (key, value) VALUES
 ('trialDays', '14'),
 ('signupEnabled', 'true'),
 ('defaultPlan', '"growth"'),
 ('supportPhone', '""'),
 ('supportEmail', '""'),
 ('announcement', '{"text":"","tone":"info","active":false}'),
 ('waPacing', '{"minGapSec":4,"maxGapSec":9,"dailyCapNewNumber":200}'),
 ('gstOnSubscription', '18');
