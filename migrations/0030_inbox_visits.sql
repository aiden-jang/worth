-- Keep the original Unfiled note, optional memory and cover intact.
CREATE TABLE inbox_visits (
  id TEXT PRIMARY KEY,
  inbox_id TEXT NOT NULL REFERENCES inbox_entries(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  happened_on TEXT NOT NULL,
  note TEXT NOT NULL,
  context_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  photo_id TEXT UNIQUE,
  content_type TEXT,
  fingerprint TEXT,
  data BLOB,
  CHECK (photo_id IS NOT NULL OR data IS NULL)
);
-- statement
CREATE INDEX inbox_visit_history ON inbox_visits(owner_id,inbox_id,happened_on DESC,created_at DESC,id DESC);
-- statement
CREATE TRIGGER inbox_visit_owner BEFORE INSERT ON inbox_visits BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM inbox_entries e WHERE e.id=NEW.inbox_id AND e.owner_id=NEW.owner_id)
    THEN RAISE(ABORT,'visit owner changed') END;
END;
-- statement
CREATE VIEW active_inbox_visits AS
  SELECT v.*,e.payload_json FROM inbox_visits v JOIN inbox_entries e
    ON e.id=v.inbox_id AND e.owner_id=v.owner_id WHERE e.trashed_at IS NULL;
