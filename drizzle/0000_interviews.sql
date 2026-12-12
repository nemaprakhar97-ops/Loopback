CREATE TABLE interviews (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
