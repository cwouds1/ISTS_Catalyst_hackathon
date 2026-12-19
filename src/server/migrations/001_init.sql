-- Phase 1: initial schema (SQLite). Run via the migration runner in Phase 2.
PRAGMA foreign_keys = ON;

CREATE TABLE schema_migrations (
  name TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ───────── Users & auth ─────────
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 2 AND 60),
  phone TEXT,                         -- private; shared only with consent
  avatar_url TEXT,
  bio TEXT CHECK (bio IS NULL OR length(bio) <= 500),
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user','moderator','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0,1)),
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','ne')),
  -- worker availability / privacy (all default OFF)
  is_available INTEGER NOT NULL DEFAULT 0 CHECK (is_available IN (0,1)),
  share_location INTEGER NOT NULL DEFAULT 0 CHECK (share_location IN (0,1)),
  search_radius_m INTEGER NOT NULL DEFAULT 1500 CHECK (search_radius_m BETWEEN 500 AND 3000),
  public_lat REAL,                    -- already fuzzed/rounded; never exact
  public_lng REAL,
  location_updated_at TEXT,
  completed_count INTEGER NOT NULL DEFAULT 0,
  rating_sum INTEGER NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,        -- store hash of token, never the token
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE email_verifications (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

-- ───────── Categories & safety ─────────
CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ne TEXT NOT NULL,
  prohibited INTEGER NOT NULL DEFAULT 0 CHECK (prohibited IN (0,1)),
  safety_note TEXT
);

-- ───────── Tasks ─────────
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  creator_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 100),
  description TEXT NOT NULL CHECK (length(description) BETWEEN 10 AND 2000),
  category_id INTEGER NOT NULL REFERENCES categories(id),
  est_duration_min INTEGER NOT NULL CHECK (est_duration_min BETWEEN 5 AND 1440),
  apply_deadline TEXT NOT NULL,
  pay_amount_npr INTEGER NOT NULL CHECK (pay_amount_npr >= 0),
  pay_type TEXT NOT NULL CHECK (pay_type IN ('fixed','hourly','negotiable')),
  destination_text TEXT NOT NULL,     -- PRIVATE until assigned
  exact_lat REAL NOT NULL,            -- PRIVATE until assigned
  exact_lng REAL NOT NULL,
  public_lat REAL NOT NULL,           -- fuzzed copy shown on the public map
  public_lng REAL NOT NULL,
  requirements TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN
    ('OPEN','RESERVED','ASSIGNED','WORKER_COMPLETED','COMPLETED','DISPUTED','CANCELLED','DELETED')),
  assigned_worker_id INTEGER REFERENCES users(id),
  completion_deadline TEXT,           -- creator must respond by this time
  version INTEGER NOT NULL DEFAULT 1, -- optimistic concurrency
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_tasks_public ON tasks(status, public_lat, public_lng);
CREATE INDEX idx_tasks_creator ON tasks(creator_id);
CREATE INDEX idx_tasks_worker ON tasks(assigned_worker_id);

CREATE TABLE task_photos (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  path TEXT NOT NULL
);

-- ───────── Applications & invitations ─────────
CREATE TABLE applications (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  worker_id INTEGER NOT NULL REFERENCES users(id),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 500),
  experience TEXT CHECK (experience IS NULL OR length(experience) <= 500),
  status TEXT NOT NULL DEFAULT 'APPLIED' CHECK (status IN
    ('APPLIED','SELECTED','ACCEPTED','DECLINED','NOT_SELECTED','WITHDRAWN')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (task_id, worker_id)         -- prevents duplicate applications
);

CREATE TABLE invitations (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  application_id INTEGER NOT NULL REFERENCES applications(id),
  worker_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN
    ('PENDING','ACCEPTED','DECLINED','EXPIRED','CANCELLED')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  responded_at TEXT
);
-- Database-level guarantee: at most ONE live invitation per task.
CREATE UNIQUE INDEX uq_one_live_invitation
  ON invitations(task_id) WHERE status IN ('PENDING','ACCEPTED');

-- ───────── Privacy consent ─────────
CREATE TABLE contact_consents (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  granted INTEGER NOT NULL DEFAULT 0 CHECK (granted IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (task_id, user_id)
);

CREATE TABLE live_locations (          -- only while task ASSIGNED/WORKER_COMPLETED
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  consent INTEGER NOT NULL DEFAULT 0 CHECK (consent IN (0,1)),
  lat REAL, lng REAL,
  updated_at TEXT,
  PRIMARY KEY (task_id, user_id)
);

-- ───────── Completion, ratings ─────────
CREATE TABLE disputes (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id),
  opened_by INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED_COMPLETED','RESOLVED_CANCELLED')),
  resolution_note TEXT,
  resolved_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE TABLE ratings (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id),
  rater_id INTEGER NOT NULL REFERENCES users(id),
  ratee_id INTEGER NOT NULL REFERENCES users(id),
  score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  review TEXT CHECK (review IS NULL OR length(review) <= 500),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (rater_id <> ratee_id),
  UNIQUE (task_id, rater_id)           -- one rating per participant per task
);

-- ───────── Reports, violations, appeals, blocks ─────────
CREATE TABLE reports (
  id INTEGER PRIMARY KEY,
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  reported_id INTEGER NOT NULL REFERENCES users(id),
  task_id INTEGER REFERENCES tasks(id),
  reason TEXT NOT NULL,
  evidence TEXT,
  response TEXT,                       -- reported person's reply
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESPONDED','UNDER_REVIEW','DISMISSED','UPHELD')),
  reviewed_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (reporter_id <> reported_id)
);

-- Only created by a moderator after review; ignored reports never count.
CREATE TABLE violations (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  report_id INTEGER NOT NULL REFERENCES reports(id),
  action TEXT NOT NULL CHECK (action IN ('WARNING','RESTRICTION','SUSPENSION')),
  note TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE appeals (
  id INTEGER PRIMARY KEY,
  violation_id INTEGER NOT NULL REFERENCES violations(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','GRANTED','DENIED')),
  decided_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE blocks (
  blocker_id INTEGER NOT NULL REFERENCES users(id),
  blocked_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

-- ───────── Notifications, realtime log, audit ─────────
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  task_id INTEGER REFERENCES tasks(id),
  data TEXT,                           -- JSON
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_notif_user ON notifications(user_id, is_read);

-- Monotonic event log: on reconnect a client sends its last `seq` and the server
-- replays missed events (or tells the client to reload full state).
CREATE TABLE realtime_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL,               -- 'public' or 'user:<id>'
  type TEXT NOT NULL,
  payload TEXT NOT NULL,               -- JSON, already privacy-filtered
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_rt_channel ON realtime_events(channel, seq);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  target_type TEXT,
  target_id INTEGER,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ───────── Integrity triggers ─────────
-- 1. Task content is frozen once a worker is reserved (status != OPEN).
CREATE TRIGGER trg_task_frozen
BEFORE UPDATE OF title, description, category_id, est_duration_min, apply_deadline,
  pay_amount_npr, pay_type, destination_text, exact_lat, exact_lng, requirements, notes ON tasks
WHEN OLD.status <> 'OPEN'
BEGIN SELECT RAISE(ABORT, 'task cannot be edited after a worker is selected'); END;

-- 2. Only legal status transitions.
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

-- 3. A task can only be ASSIGNED with a worker, and never to its creator.
CREATE TRIGGER trg_task_assign_guard
BEFORE UPDATE OF status ON tasks
WHEN NEW.status = 'ASSIGNED' AND (NEW.assigned_worker_id IS NULL OR NEW.assigned_worker_id = NEW.creator_id)
BEGIN SELECT RAISE(ABORT, 'invalid worker for assignment'); END;

-- 4. Completed count increases exactly once, at the moment of COMPLETED.
CREATE TRIGGER trg_task_completed_count
AFTER UPDATE OF status ON tasks
WHEN NEW.status = 'COMPLETED' AND OLD.status <> 'COMPLETED'
BEGIN
  UPDATE users SET completed_count = completed_count + 1 WHERE id = NEW.assigned_worker_id;
END;

-- 5. Ratings only for COMPLETED tasks, only between the two participants.
CREATE TRIGGER trg_rating_guard
BEFORE INSERT ON ratings
WHEN NOT EXISTS (
  SELECT 1 FROM tasks t WHERE t.id = NEW.task_id AND t.status = 'COMPLETED'
    AND ((t.creator_id = NEW.rater_id AND t.assigned_worker_id = NEW.ratee_id)
      OR (t.assigned_worker_id = NEW.rater_id AND t.creator_id = NEW.ratee_id)))
BEGIN SELECT RAISE(ABORT, 'rating not allowed for this task/user'); END;

CREATE TRIGGER trg_rating_totals
AFTER INSERT ON ratings
BEGIN
  UPDATE users SET rating_sum = rating_sum + NEW.score, rating_count = rating_count + 1
  WHERE id = NEW.ratee_id;
END;

-- 6. Prohibited categories cannot be published.
CREATE TRIGGER trg_task_prohibited
BEFORE INSERT ON tasks
WHEN (SELECT prohibited FROM categories WHERE id = NEW.category_id) = 1
BEGIN SELECT RAISE(ABORT, 'category is prohibited'); END;

-- ───────── Seed data ─────────
INSERT INTO categories (slug,name_en,name_ne,prohibited,safety_note) VALUES
 ('cleaning','Cleaning','सफाइ',0,NULL),
 ('delivery','Delivery & errands','सामान पुर्‍याउने',0,NULL),
 ('moving','Moving & lifting','सामान सार्ने',0,NULL),
 ('repairs','Minor repairs','सामान्य मर्मत',0,NULL),
 ('gardening','Gardening','बगैंचा',0,NULL),
 ('tutoring','Tutoring','ट्युसन',0,NULL),
 ('other','Other','अन्य',0,NULL),
 ('hazardous','Hazardous work','जोखिमपूर्ण काम',1,'Prohibited: electrical, heights, chemicals'),
 ('childcare_unvetted','Unsupervised care of children/vulnerable people',
  'बालबालिका/जोखिममा परेका व्यक्तिको एक्लै हेरचाह',1,'Prohibited: vulnerable-user safety');

INSERT INTO schema_migrations(name) VALUES ('001_init');
