ALTER TABLE inbox_visits ADD COLUMN trashed_at INTEGER;
-- statement
DROP VIEW active_inbox_visits;
-- statement
CREATE VIEW active_inbox_visits AS
  SELECT v.*,e.payload_json FROM inbox_visits v JOIN inbox_entries e
    ON e.id=v.inbox_id AND e.owner_id=v.owner_id
    WHERE e.trashed_at IS NULL AND v.trashed_at IS NULL;
-- statement
CREATE INDEX inbox_visit_trash ON inbox_visits(owner_id,trashed_at) WHERE trashed_at IS NOT NULL;
