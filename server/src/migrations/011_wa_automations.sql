-- WhatsApp automations that run on the server, so every counter, the QR page and the kitchen screen
-- trigger them the same way, and each message goes out once.

-- Flows: "when this happens, send this message (with a photo, video or PDF) to the guest".
CREATE TABLE wa_flows (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  builtin       text,                 -- key of a starter flow, so it is seeded once
  name          text NOT NULL,
  trigger       text NOT NULL,        -- order_placed, order_ready, order_served, bill_paid, order_cancelled, stamp_earned, reward_unlocked, inactive, first_visit
  delay_min     integer NOT NULL DEFAULT 0,
  message       text NOT NULL DEFAULT '',
  media         jsonb,                -- { fileId, kind, name, mime }
  attach_bill   boolean NOT NULL DEFAULT false,
  conditions    jsonb NOT NULL DEFAULT '{}', -- { minAmount, channels: [], days: n }
  enabled       boolean NOT NULL DEFAULT true,
  sent          integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wa_flows_restaurant_idx ON wa_flows(restaurant_id, trigger) WHERE enabled;
CREATE UNIQUE INDEX wa_flows_builtin_uq ON wa_flows(restaurant_id, builtin) WHERE builtin IS NOT NULL;

-- Campaigns: one message (with optional media) to a group of guests, now or at a set time.
CREATE TABLE wa_campaigns (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name          text NOT NULL,
  message       text NOT NULL DEFAULT '',
  media         jsonb,
  audience      jsonb NOT NULL DEFAULT '{}', -- { segment: all|new|regular|loyal|inactive|custom, phones: [] }
  status        text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('draft','scheduled','sending','sent','cancelled')),
  scheduled_at  timestamptz NOT NULL DEFAULT now(),
  total         integer NOT NULL DEFAULT 0,
  queued        integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wa_campaigns_due_idx ON wa_campaigns(status, scheduled_at) WHERE status = 'scheduled';
CREATE INDEX wa_campaigns_restaurant_idx ON wa_campaigns(restaurant_id, created_at DESC);

-- Owner reports on WhatsApp: the number they go to, timed reports, and the "hi" menu.
CREATE TABLE wa_report_settings (
  restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
  phone         text NOT NULL DEFAULT '',
  extra_phones  text[] NOT NULL DEFAULT '{}',
  schedules     jsonb NOT NULL DEFAULT '[]', -- [{ id, report, every: day|week|month, at: 'HH:MM', weekday, monthday, enabled }]
  bot_enabled   boolean NOT NULL DEFAULT true,
  last_sent     jsonb NOT NULL DEFAULT '{}',
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Messages can carry a photo, video or document (by address, or a small generated PDF inline).
ALTER TABLE wa_messages ADD COLUMN IF NOT EXISTS media jsonb;
ALTER TABLE wa_messages DROP CONSTRAINT IF EXISTS wa_messages_status_check;
ALTER TABLE wa_messages ADD CONSTRAINT wa_messages_status_check CHECK (status IN ('queued','sending','sent','failed','blocked','skipped'));

-- Kitchen progress per order (ready, served) is read by order id.
CREATE INDEX IF NOT EXISTS sync_kots_order_idx ON sync_docs (outlet_id, (data->>'orderId')) WHERE store = 'pos' AND coll = 'kots';

-- Guests who replied STOP get no more offers (order and bill messages still go out).
CREATE TABLE wa_optouts (
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  phone         text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, phone)
);
