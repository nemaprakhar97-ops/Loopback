-- Response times now count automatically once a user has been shown the notice in the
-- tracker. A row means the notice was shown (consented_at holds when); stopped = 1 means
-- the user turned it off, and it stays off until they turn it on again.
ALTER TABLE response_sharing ADD COLUMN stopped INTEGER NOT NULL DEFAULT 0;
