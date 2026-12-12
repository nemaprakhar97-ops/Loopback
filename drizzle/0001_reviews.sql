CREATE TABLE reviews (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  process_id TEXT NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, process_id)
);
