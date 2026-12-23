-- Country (ISO 3166-1 alpha-2, lowercase) where a job was posted, so people anywhere in the world can browse by country.
ALTER TABLE tasks ADD COLUMN country_code TEXT;
