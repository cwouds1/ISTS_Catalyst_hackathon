-- Email OTP verification removed; emails are collected but not verified.
DROP TABLE IF EXISTS email_otps;
INSERT INTO schema_migrations(name) VALUES ('003_remove_otp');
