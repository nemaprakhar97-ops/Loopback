-- Company response times. A user who agrees once shares, for each application, only the
-- company, the role and two day counts. Never dates, notes, names or email content.
CREATE TABLE response_sharing (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 consented_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE response_times (
 process_id TEXT PRIMARY KEY NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 company TEXT NOT NULL,
 role TEXT NOT NULL,
 ats_days INTEGER,
 person_days INTEGER,
 CHECK (ats_days IS NOT NULL OR person_days IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX response_times_owner_idx ON response_times(owner_id);
