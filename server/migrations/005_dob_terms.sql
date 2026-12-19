-- Date of birth (age check at sign-up) and acceptance of the Terms and Conditions.
ALTER TABLE users ADD COLUMN date_of_birth TEXT;       -- YYYY-MM-DD, private
ALTER TABLE users ADD COLUMN terms_accepted_at TEXT;   -- set once the user accepts the terms and confirms 16+
INSERT INTO schema_migrations(name) VALUES ('005_dob_terms');
