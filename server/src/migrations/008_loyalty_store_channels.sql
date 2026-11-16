-- Guest accounts with points and stamps kept on the server (one card per restaurant, shared by its outlets),
-- the bills each guest can download, the BiteChez supplies store, and online ordering platforms.

CREATE TABLE IF NOT EXISTS guests (
  restaurant_id   uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  phone           text NOT NULL,
  name            text NOT NULL DEFAULT '',
  birthday        date,
  pin_hash        text,              -- NULL until the guest sets a PIN, or after staff reset it
  points          integer NOT NULL DEFAULT 0 CHECK (points >= 0),
  lifetime_points integer NOT NULL DEFAULT 0,
  stamps          integer NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  cards           integer NOT NULL DEFAULT 0,
  visits          integer NOT NULL DEFAULT 0,
  spend           integer NOT NULL DEFAULT 0,
  favourites      jsonb NOT NULL DEFAULT '[]',
  note            text NOT NULL DEFAULT '',
  first_outlet    uuid REFERENCES outlets(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_visit_at   timestamptz,
  PRIMARY KEY (restaurant_id, phone)
);
CREATE INDEX IF NOT EXISTS guests_recent_idx ON guests (restaurant_id, last_visit_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS guest_ledger (
  id            bigserial PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id     uuid REFERENCES outlets(id) ON DELETE SET NULL,
  phone         text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('points', 'stamps')),
  delta         integer NOT NULL,
  note          text NOT NULL DEFAULT '',
  ref           text,
  by_name       text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guest_ledger_phone_idx ON guest_ledger (restaurant_id, phone, id DESC);
-- One automatic award per bill.
CREATE UNIQUE INDEX IF NOT EXISTS guest_ledger_auto_idx ON guest_ledger (restaurant_id, kind, ref) WHERE ref IS NOT NULL AND ref LIKE 'bill:%';

CREATE TABLE IF NOT EXISTS guest_rewards (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  phone         text NOT NULL,
  code          text NOT NULL,
  label         text NOT NULL,
  kind          text NOT NULL DEFAULT 'stamp-gift',
  used_at       timestamptz,
  used_by       text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guest_rewards_phone_idx ON guest_rewards (restaurant_id, phone, created_at DESC);

-- A copy of each paid bill that carries a guest's phone, so the guest can see and download it.
CREATE TABLE IF NOT EXISTS guest_bills (
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id     uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  order_id      text NOT NULL,
  phone         text NOT NULL,
  bill_no       text NOT NULL DEFAULT '',
  channel       text NOT NULL DEFAULT '',
  table_id      text,
  lines         jsonb NOT NULL DEFAULT '[]',
  subtotal      integer NOT NULL DEFAULT 0,
  discount      integer NOT NULL DEFAULT 0,
  tax           integer NOT NULL DEFAULT 0,
  total         integer NOT NULL DEFAULT 0,
  pay_mode      text NOT NULL DEFAULT '',
  paid_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (outlet_id, order_id)
);
CREATE INDEX IF NOT EXISTS guest_bills_phone_idx ON guest_bills (restaurant_id, phone, paid_at DESC);

-- ------------------------------------------------------------------ BiteChez supplies store
CREATE TABLE IF NOT EXISTS store_categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  icon       text NOT NULL DEFAULT 'package',
  sort       integer NOT NULL DEFAULT 0,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS store_products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES store_categories(id) ON DELETE SET NULL,
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  unit        text NOT NULL DEFAULT 'piece',
  price       integer NOT NULL CHECK (price >= 0),
  mrp         integer,
  gst_pct     numeric(5,2) NOT NULL DEFAULT 18,
  image       text,
  min_qty     integer NOT NULL DEFAULT 1 CHECK (min_qty >= 1),
  max_qty     integer NOT NULL DEFAULT 100,
  step        integer NOT NULL DEFAULT 1 CHECK (step >= 1),
  stock       integer,               -- NULL means not tracked
  active      boolean NOT NULL DEFAULT true,
  featured    boolean NOT NULL DEFAULT false,
  sort        integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS store_products_cat_idx ON store_products (category_id, sort);

CREATE TABLE IF NOT EXISTS store_media (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mime       text NOT NULL,
  bytes      integer NOT NULL,
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS store_order_no START 1001;
CREATE TABLE IF NOT EXISTS store_orders (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  no              integer NOT NULL DEFAULT nextval('store_order_no') UNIQUE,
  restaurant_id   uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id       uuid REFERENCES outlets(id) ON DELETE SET NULL,
  placed_by       uuid,
  placed_by_name  text NOT NULL DEFAULT '',
  items           jsonb NOT NULL,
  subtotal        integer NOT NULL,
  gst             integer NOT NULL,
  delivery        integer NOT NULL DEFAULT 0,
  total           integer NOT NULL,
  status          text NOT NULL DEFAULT 'placed' CHECK (status IN ('placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled')),
  payment_method  text NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod', 'online')),
  payment_status  text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  gateway_order_id text UNIQUE,
  ship_name       text NOT NULL DEFAULT '',
  ship_phone      text NOT NULL DEFAULT '',
  ship_address    text NOT NULL DEFAULT '',
  note            text NOT NULL DEFAULT '',
  admin_note      text NOT NULL DEFAULT '',
  tracking        text NOT NULL DEFAULT '',
  history         jsonb NOT NULL DEFAULT '[]',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS store_orders_rest_idx ON store_orders (restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS store_orders_status_idx ON store_orders (status, created_at DESC);

-- ------------------------------------------------------------------ online ordering platforms (Swiggy, Zomato, ...)
CREATE TABLE IF NOT EXISTS channel_links (
  outlet_id     uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  platform      text NOT NULL,           -- swiggy, zomato, magicpin, ondc, urbanpiper, website, custom
  enabled       boolean NOT NULL DEFAULT true,
  store_id      text NOT NULL DEFAULT '', -- the outlet id on that platform
  api_key_enc   text,                     -- partner or middleware API key, encrypted
  api_user      text NOT NULL DEFAULT '',
  hook_secret   text NOT NULL,            -- part of the webhook URL; rotates on demand
  auto_accept   boolean NOT NULL DEFAULT false,
  prep_minutes  integer NOT NULL DEFAULT 20,
  orders_count  integer NOT NULL DEFAULT 0,
  last_order_at timestamptz,
  last_error    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (outlet_id, platform)
);

CREATE TABLE IF NOT EXISTS channel_orders (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id     uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  platform      text NOT NULL,
  ext_id        text NOT NULL,
  status        text NOT NULL DEFAULT 'new',
  customer      jsonb NOT NULL DEFAULT '{}',
  items         jsonb NOT NULL DEFAULT '[]',
  total         integer NOT NULL DEFAULT 0,
  raw           jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, platform, ext_id)
);
CREATE INDEX IF NOT EXISTS channel_orders_recent_idx ON channel_orders (outlet_id, created_at DESC);
