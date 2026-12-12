ALTER TABLE reports ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'dismissed', 'hidden'));
