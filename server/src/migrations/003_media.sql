-- Photos restaurants upload (menu items). Kept in PostgreSQL so the daily backup includes them.
CREATE TABLE IF NOT EXISTS media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  mime text NOT NULL,
  bytes integer NOT NULL,
  data bytea NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS media_restaurant_idx ON media (restaurant_id, created_at DESC);
