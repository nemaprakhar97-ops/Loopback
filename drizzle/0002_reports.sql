CREATE TABLE reports (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (owner_id, review_id)
);
