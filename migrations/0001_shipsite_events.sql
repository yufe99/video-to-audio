-- shipsite_events: append-only measurement rows for this site's Worker.
-- Additive only. Rows older than 90 days are cleared only by a separate,
-- owner-authorized maintenance action, never by this migration or an insert.

CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '',
  props TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS shipsite_events_occurred_at_idx
  ON shipsite_events (occurred_at);

CREATE INDEX IF NOT EXISTS shipsite_events_name_occurred_at_idx
  ON shipsite_events (name, occurred_at);
