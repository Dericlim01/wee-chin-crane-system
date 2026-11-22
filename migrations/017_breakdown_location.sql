-- Keep the original site text and immutable report content. A location can be
-- supplied as text, a complete coordinate pair, or both.
ALTER TABLE breakdown_reports DROP CONSTRAINT breakdown_reports_site_check;
ALTER TABLE breakdown_reports ALTER COLUMN site SET DEFAULT '';
ALTER TABLE breakdown_reports ADD CONSTRAINT breakdown_reports_site_check
 CHECK(length(trim(site)) <= 300);
ALTER TABLE breakdown_reports ADD CONSTRAINT breakdown_reports_location_check
 CHECK(length(trim(site)) > 0 OR (latitude IS NOT NULL AND longitude IS NOT NULL));
