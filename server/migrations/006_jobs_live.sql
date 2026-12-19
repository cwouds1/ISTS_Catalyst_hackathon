-- Jobs, applications and notifications become real, shared data (two users on two devices).
-- `tasks` is recreated because location columns must be optional (no map yet). It was empty.
DROP TABLE tasks;
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  creator_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 100),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 10 AND 2000),
  category_id INTEGER NOT NULL REFERENCES categories(id),
  est_duration_min INTEGER NOT NULL CHECK (est_duration_min BETWEEN 5 AND 1440),
  apply_deadline TEXT NOT NULL,                 -- ISO time when applications close
  pay_amount_npr INTEGER NOT NULL CHECK (pay_amount_npr >= 0),
  pay_type TEXT NOT NULL CHECK (pay_type IN ('fixed','hourly','negotiable')),
  destination_text TEXT NOT NULL,
  exact_lat REAL, exact_lng REAL, public_lat REAL, public_lng REAL,   -- used when the map arrives
  requirements TEXT CHECK (requirements IS NULL OR length(requirements) <= 500),
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 500),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN
    ('OPEN','RESERVED','ASSIGNED','WORKER_COMPLETED','COMPLETED','DISPUTED','CANCELLED','DELETED')),
  assigned_worker_id INTEGER REFERENCES users(id),
  accepted_application_id INTEGER,
  creator_lat REAL, creator_lng REAL,           -- poster's location, captured when they accept (private)
  completion_deadline TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_tasks_public ON tasks(status, public_lat, public_lng);
CREATE INDEX idx_tasks_creator ON tasks(creator_id);
CREATE INDEX idx_tasks_worker ON tasks(assigned_worker_id);

CREATE TRIGGER trg_task_frozen
BEFORE UPDATE OF title, description, category_id, est_duration_min, apply_deadline,
  pay_amount_npr, pay_type, destination_text, exact_lat, exact_lng, requirements, notes ON tasks
WHEN OLD.status <> 'OPEN'
BEGIN SELECT RAISE(ABORT, 'task cannot be edited after a worker is selected'); END;

CREATE TRIGGER trg_task_transition
BEFORE UPDATE OF status ON tasks
WHEN NEW.status <> OLD.status AND NOT (
  (OLD.status='OPEN'             AND NEW.status IN ('RESERVED','DELETED','CANCELLED')) OR
  (OLD.status='RESERVED'         AND NEW.status IN ('OPEN','ASSIGNED','CANCELLED')) OR
  (OLD.status='ASSIGNED'         AND NEW.status IN ('WORKER_COMPLETED','CANCELLED','DISPUTED')) OR
  (OLD.status='WORKER_COMPLETED' AND NEW.status IN ('COMPLETED','DISPUTED')) OR
  (OLD.status='DISPUTED'         AND NEW.status IN ('COMPLETED','CANCELLED'))
)
BEGIN SELECT RAISE(ABORT, 'illegal task status transition'); END;

CREATE TRIGGER trg_task_assign_guard
BEFORE UPDATE OF status ON tasks
WHEN NEW.status = 'ASSIGNED' AND (NEW.assigned_worker_id IS NULL OR NEW.assigned_worker_id = NEW.creator_id)
BEGIN SELECT RAISE(ABORT, 'invalid worker for assignment'); END;

CREATE TRIGGER trg_task_completed_count
AFTER UPDATE OF status ON tasks
WHEN NEW.status = 'COMPLETED' AND OLD.status <> 'COMPLETED'
BEGIN UPDATE users SET completed_count = completed_count + 1 WHERE id = NEW.assigned_worker_id; END;

CREATE TRIGGER trg_task_prohibited
BEFORE INSERT ON tasks
WHEN (SELECT prohibited FROM categories WHERE id = NEW.category_id) = 1
BEGIN SELECT RAISE(ABORT, 'category is prohibited'); END;

-- Applicant's location at the moment they applied (shown to the poster only after acceptance).
ALTER TABLE applications ADD COLUMN applicant_lat REAL;
ALTER TABLE applications ADD COLUMN applicant_lng REAL;
-- Consent to show the phone number to the other person once a job is accepted.
ALTER TABLE users ADD COLUMN share_phone INTEGER NOT NULL DEFAULT 0 CHECK (share_phone IN (0,1));

INSERT INTO schema_migrations(name) VALUES ('006_jobs_live');
