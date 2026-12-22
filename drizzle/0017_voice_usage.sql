-- Daily counters that keep voice notes and people search inside the free tiers.
-- user_id '*' is the total for everyone. Counts only: no audio, text or names.
CREATE TABLE voice_usage (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, kind)
);
