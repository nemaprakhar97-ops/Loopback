-- Counts emails dropped today as not job-related, per address. A high count means
-- the user probably forwards all their mail, and the app warns them. No email content.
ALTER TABLE import_addresses ADD COLUMN ignored_count INTEGER NOT NULL DEFAULT 0;
