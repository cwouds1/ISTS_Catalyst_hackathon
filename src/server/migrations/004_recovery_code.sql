-- Password recovery without email: a one-time recovery code shown to the user at sign-up.
ALTER TABLE users ADD COLUMN recovery_hash TEXT;
ALTER TABLE users ADD COLUMN recovery_failed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN recovery_locked_until TEXT;
INSERT INTO schema_migrations(name) VALUES ('004_recovery_code');
