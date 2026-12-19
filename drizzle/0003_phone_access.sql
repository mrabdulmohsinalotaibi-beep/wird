CREATE TABLE wird_phone_identities (phone TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, identity_email TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE wird_phone_challenges (phone TEXT PRIMARY KEY, challenge TEXT NOT NULL UNIQUE, verification_sid TEXT NOT NULL DEFAULT '', purpose TEXT NOT NULL CHECK(purpose IN ('login','link')), target_user_id TEXT NOT NULL DEFAULT '', target_email TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE wird_phone_limits (bucket TEXT PRIMARY KEY, used INTEGER NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE wird_phone_sessions (digest TEXT PRIMARY KEY, phone TEXT NOT NULL REFERENCES wird_phone_identities(phone) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX wird_phone_sessions_expiry ON wird_phone_sessions(expires_at);
