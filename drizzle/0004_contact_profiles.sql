ALTER TABLE wird_accounts ADD COLUMN mobile TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE wird_requests ADD COLUMN guardian_mobile TEXT NOT NULL DEFAULT '';
