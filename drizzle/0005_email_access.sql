CREATE TABLE wird_email_identities (email TEXT PRIMARY KEY COLLATE NOCASE, user_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE wird_email_challenges (email TEXT PRIMARY KEY COLLATE NOCASE, token_digest TEXT NOT NULL UNIQUE, return_path TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE wird_email_sessions (digest TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES wird_email_identities(email) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX wird_email_sessions_expiry ON wird_email_sessions(expires_at);
