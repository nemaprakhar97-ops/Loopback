-- Email import. A user's private forwarding address, and the facts read from each
-- recruitment email until the user accepts or dismisses them. Email bodies are never stored.
CREATE TABLE import_addresses (
 user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 token TEXT NOT NULL UNIQUE,
 consented_at TEXT NOT NULL,
 confirmation TEXT CHECK (confirmation IS NULL OR json_valid(confirmation)),
 confirmation_at TEXT,
 day TEXT NOT NULL DEFAULT '',
 day_count INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE email_imports (
 id TEXT PRIMARY KEY NOT NULL,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 fingerprint TEXT NOT NULL,
 via TEXT NOT NULL CHECK (via IN ('forward', 'button')),
 payload TEXT NOT NULL CHECK (json_valid(payload)),
 created_at TEXT NOT NULL,
 UNIQUE (owner_id, fingerprint)
);
--> statement-breakpoint
CREATE INDEX email_imports_owner_idx ON email_imports(owner_id, created_at);
