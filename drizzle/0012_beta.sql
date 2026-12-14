CREATE TABLE activity_daily (
 day TEXT NOT NULL, browser TEXT NOT NULL, account TEXT NOT NULL, feature TEXT NOT NULL,
 hits INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(day,browser,account,feature)
);
--> statement-breakpoint
CREATE TABLE beta_feedback (
 id TEXT PRIMARY KEY, day TEXT NOT NULL, sender TEXT NOT NULL, feature TEXT NOT NULL,
 kind TEXT NOT NULL, message TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX feedback_sender_day ON beta_feedback(sender,day);
