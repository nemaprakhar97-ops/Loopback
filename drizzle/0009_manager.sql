CREATE TABLE manager_reviews (id TEXT PRIMARY KEY, owner TEXT NOT NULL, profile TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', UNIQUE(owner,profile));
