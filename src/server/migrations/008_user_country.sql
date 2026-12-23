-- The country each person signed up from (ISO 3166-1 alpha-2, lowercase). Their phone number is stored with that country's international calling code.
ALTER TABLE users ADD COLUMN country_code TEXT;
