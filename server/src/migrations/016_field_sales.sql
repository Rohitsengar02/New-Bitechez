-- BiteChez Field: the sales team's Android app. Team logins, restaurant visits with GPS,
-- live team locations, WhatsApp intro messages and Google Sheet sync. Nothing here touches the POS tables.

ALTER TABLE sessions DROP CONSTRAINT IF EXISTS sessions_kind_check;
ALTER TABLE sessions ADD CONSTRAINT sessions_kind_check CHECK (kind IN ('user', 'admin', 'field'));

CREATE TABLE field_agents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  email         text NOT NULL,
  mobile        text,
  password_hash text,                       -- NULL for a super admin who signs in with the admin panel password
  role          text NOT NULL DEFAULT 'agent' CHECK (role IN ('agent', 'admin')),
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'blocked')),
  admin_id      uuid REFERENCES admins(id) ON DELETE SET NULL,
  last_lat      double precision,
  last_lng      double precision,
  last_acc      real,
  last_loc_at   timestamptz,
  last_seen     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX field_agents_email_uq ON field_agents (lower(email));
CREATE UNIQUE INDEX field_agents_mobile_uq ON field_agents (mobile) WHERE mobile IS NOT NULL;

CREATE TABLE field_visits (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id        text NOT NULL,           -- made on the phone, so a visit saved offline is never stored twice
  agent_id         uuid NOT NULL REFERENCES field_agents(id) ON DELETE CASCADE,
  resto_name       text NOT NULL,
  business_type    text,
  owner_name       text,
  owner_mobile     text,
  contact_name     text,
  contact_mobile   text,
  contact_role     text,
  extra_numbers    text[] NOT NULL DEFAULT '{}',
  email            text,
  city             text,
  address          text,
  outlets          integer,
  billing_software text,
  has_subscription boolean,
  subscription_plan text,
  subscription_cost integer,
  subscription_renewal text,
  interest         text CHECK (interest IN ('hot', 'warm', 'cold')),
  status           text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'follow_up', 'demo', 'won', 'lost')),
  follow_up_at     date,
  notes            text,
  lat              double precision,
  lng              double precision,
  accuracy         real,
  located_at       timestamptz,
  wa_requested     boolean NOT NULL DEFAULT false,
  sheet_row        integer,
  sheet_dirty      boolean NOT NULL DEFAULT true,
  sheet_error      text,
  visited_at       timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id, client_id)
);
CREATE INDEX field_visits_agent_idx ON field_visits (agent_id, visited_at DESC);
CREATE INDEX field_visits_time_idx ON field_visits (visited_at DESC);
CREATE INDEX field_visits_sheet_idx ON field_visits (updated_at) WHERE sheet_dirty;

-- Where each team member was while the app was open (kept 45 days).
CREATE TABLE field_locations (
  id        bigserial PRIMARY KEY,
  agent_id  uuid NOT NULL REFERENCES field_agents(id) ON DELETE CASCADE,
  lat       double precision NOT NULL,
  lng       double precision NOT NULL,
  acc       real,
  at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX field_locations_agent_idx ON field_locations (agent_id, at DESC);

-- One row: WhatsApp message settings and the Google Sheet link. The service account key is AES-GCM encrypted.
CREATE TABLE field_config (
  id          integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data        jsonb NOT NULL DEFAULT '{}',
  sa_enc      text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO field_config (id) VALUES (1);
