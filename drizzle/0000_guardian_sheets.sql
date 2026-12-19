CREATE TABLE guardian_sheets (student_id TEXT PRIMARY KEY, guardian_email TEXT NOT NULL COLLATE NOCASE, sheet TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX guardian_sheets_email ON guardian_sheets(guardian_email);
