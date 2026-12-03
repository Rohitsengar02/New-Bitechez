-- BiteChez Field v2: live routes move out of the database into the cache (kept one day only),
-- an image for the WhatsApp intro, and a start/end of each working day.

DROP TABLE IF EXISTS field_locations;

ALTER TABLE field_config ADD COLUMN IF NOT EXISTS wa_image bytea;
ALTER TABLE field_config ADD COLUMN IF NOT EXISTS wa_image_mime text;

-- One small row per member per working day: when they started and ended, and how far they went.
CREATE TABLE field_days (
  agent_id    uuid NOT NULL REFERENCES field_agents(id) ON DELETE CASCADE,
  day         date NOT NULL,
  started_at  timestamptz NOT NULL DEFAULT now(),
  ended_at    timestamptz,
  start_lat   double precision,
  start_lng   double precision,
  end_lat     double precision,
  end_lng     double precision,
  km          real,
  PRIMARY KEY (agent_id, day)
);
CREATE INDEX field_days_day_idx ON field_days (day DESC);
