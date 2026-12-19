-- Email OTP verification (replaces link-based email_verifications for sign-up).
CREATE TABLE email_otps (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,            -- HMAC of the code; plain code is never stored
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX uq_users_phone ON users(phone) WHERE phone IS NOT NULL;
INSERT INTO schema_migrations(name) VALUES ('002_email_otp');
