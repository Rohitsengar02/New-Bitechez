-- Restaurant websites: every restaurant gets a free site at <slug>.bitechez.com built from its own menu,
-- can connect its own domain from the POS (More tools > Website), and takes prepaid online orders on it.

CREATE TABLE restaurant_sites (
  restaurant_id  uuid PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
  slug           text NOT NULL,
  outlet_id      uuid REFERENCES outlets(id) ON DELETE SET NULL,  -- whose menu and kitchen the site uses
  published      boolean NOT NULL DEFAULT false,
  blocked        boolean NOT NULL DEFAULT false,                   -- switched off by BiteChez admin
  blocked_reason text,
  config         jsonb NOT NULL DEFAULT '{}',                      -- design, content, ordering, SEO
  place_id       text NOT NULL DEFAULT '',                         -- Google place for real reviews
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX restaurant_sites_slug_uq ON restaurant_sites(lower(slug));

-- Custom domains. The owner adds one DNS record; a job checks it every few minutes and switches it on.
CREATE TABLE site_domains (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id  uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  domain         text NOT NULL,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'live', 'blocked')),
  last_error     text,
  last_check_at  timestamptz,
  checks         integer NOT NULL DEFAULT 0,
  https_ok       boolean NOT NULL DEFAULT false,
  live_at        timestamptz,
  blocked_reason text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX site_domains_domain_uq ON site_domains(lower(domain));
CREATE INDEX site_domains_restaurant_idx ON site_domains(restaurant_id);
CREATE INDEX site_domains_status_idx ON site_domains(status);

-- Orders placed on a restaurant website. Paid online only (no cash on delivery); sent to the POS once paid.
CREATE TABLE site_orders (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL,                     -- short number shown to the guest, like W4K7Q
  restaurant_id    uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id        uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  mode             text NOT NULL CHECK (mode IN ('delivery', 'pickup')),
  customer         jsonb NOT NULL DEFAULT '{}',
  items            jsonb NOT NULL DEFAULT '[]',
  subtotal         integer NOT NULL,
  delivery_fee     integer NOT NULL DEFAULT 0,
  gst              numeric(12,2) NOT NULL DEFAULT 0,
  total            integer NOT NULL CHECK (total > 0),
  note             text NOT NULL DEFAULT '',
  status           text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment', 'paid', 'failed')),
  bill_payment_id  uuid REFERENCES bill_payments(id) ON DELETE SET NULL,
  channel_order_id uuid,
  token            text NOT NULL,                     -- lets the guest's browser follow the order
  host             text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  paid_at          timestamptz
);
CREATE INDEX site_orders_restaurant_idx ON site_orders(restaurant_id, created_at DESC);
CREATE INDEX site_orders_pending_idx ON site_orders(status, created_at) WHERE status = 'awaiting_payment';
CREATE UNIQUE INDEX site_orders_payment_uq ON site_orders(bill_payment_id);

-- Website orders are paid through the restaurant's own gateway like counter and QR bills.
ALTER TABLE bill_payments DROP CONSTRAINT IF EXISTS bill_payments_source_check;
ALTER TABLE bill_payments ADD CONSTRAINT bill_payments_source_check CHECK (source IN ('pos', 'qr', 'web'));
