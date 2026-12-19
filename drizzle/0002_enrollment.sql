CREATE TABLE wird_accounts (user_id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('teacher','center','guardian')), name TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE wird_circles (id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX wird_circles_teacher ON wird_circles(teacher_id);
--> statement-breakpoint
CREATE TABLE wird_requests (id TEXT PRIMARY KEY, circle_id TEXT NOT NULL REFERENCES wird_circles(id), guardian_id TEXT NOT NULL, guardian_email TEXT NOT NULL, student_name TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined')), made_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(circle_id,guardian_id,student_name));
--> statement-breakpoint
CREATE INDEX wird_requests_guardian ON wird_requests(guardian_id);
