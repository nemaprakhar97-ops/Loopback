-- When an automatically forwarded email (a Gmail filter or an Outlook rule) last arrived.
-- Only a time: it tells the user that automatic forwarding works.
ALTER TABLE import_addresses ADD COLUMN auto_forward_at TEXT;
