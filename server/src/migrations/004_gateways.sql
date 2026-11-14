-- Each restaurant's own payment gateway (Cashfree or Razorpay) for customer bills. Secrets are encrypted.
CREATE TABLE IF NOT EXISTS restaurant_gateways (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  provider      text NOT NULL CHECK (provider IN ('cashfree', 'razorpay')),
  key_id        text NOT NULL,
  secret_enc    text NOT NULL,
  env           text NOT NULL DEFAULT 'production' CHECK (env IN ('production', 'sandbox')),
  active        boolean NOT NULL DEFAULT true,
  is_default    boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, provider)
);

-- Customer bills paid online, at the counter or from the guest QR page.
CREATE TABLE IF NOT EXISTS bill_payments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id      uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id          uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  gateway_id         uuid REFERENCES restaurant_gateways(id) ON DELETE SET NULL,
  provider           text NOT NULL,
  order_ref          text NOT NULL,
  table_ref          text,
  amount             integer NOT NULL CHECK (amount > 0),
  source             text NOT NULL CHECK (source IN ('pos', 'qr')),
  status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  gateway_order_id   text UNIQUE,
  gateway_payment_id text,
  created_by         uuid,
  device             text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  paid_at            timestamptz
);
CREATE INDEX IF NOT EXISTS bill_payments_restaurant_idx ON bill_payments (restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bill_payments_order_idx ON bill_payments (outlet_id, order_ref);
