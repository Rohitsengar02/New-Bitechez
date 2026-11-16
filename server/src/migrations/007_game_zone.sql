-- Game Zone: guests play while their order is cooked and earn points they spend as a discount at that restaurant.
CREATE TABLE IF NOT EXISTS game_wallets (
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  phone         text NOT NULL,
  name          text NOT NULL DEFAULT '',
  points        integer NOT NULL DEFAULT 0 CHECK (points >= 0),
  lifetime      integer NOT NULL DEFAULT 0,
  best          jsonb NOT NULL DEFAULT '{}',
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, phone)
);

CREATE TABLE IF NOT EXISTS game_plays (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id     uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  phone         text NOT NULL,
  order_ref     text NOT NULL,
  game          text NOT NULL,
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  score         integer,
  points        integer NOT NULL DEFAULT 0,
  valid         boolean NOT NULL DEFAULT true  -- false when the score failed the time check
);
CREATE INDEX IF NOT EXISTS game_plays_order_idx ON game_plays (outlet_id, order_ref);
CREATE INDEX IF NOT EXISTS game_plays_phone_day_idx ON game_plays (restaurant_id, phone, started_at DESC);
CREATE INDEX IF NOT EXISTS game_plays_board_idx ON game_plays (outlet_id, game, score DESC) WHERE finished_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS game_redemptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  outlet_id     uuid NOT NULL REFERENCES outlets(id) ON DELETE CASCADE,
  phone         text NOT NULL,
  order_ref     text NOT NULL,
  table_no      text NOT NULL,
  points        integer NOT NULL,
  amount        integer NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, order_ref)
);
