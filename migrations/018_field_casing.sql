-- Normalize stored values as well as HTTP input. Refuse ambiguous account names.
LOCK TABLE users, vehicles, document_types, maintenance_parts IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS (
  SELECT 1 FROM users
  GROUP BY lower(regexp_replace(username,'^[[:space:]]+|[[:space:]]+$','','g'))
  HAVING count(*) > 1
 ) THEN
  RAISE EXCEPTION 'Cannot normalize usernames: multiple accounts have the same username ignoring case. Resolve the duplicate accounts before retrying.';
 END IF;
END $$;

CREATE FUNCTION normalize_user_casing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.username := lower(regexp_replace(NEW.username,'^[[:space:]]+|[[:space:]]+$','','g'));
 NEW.role := lower(regexp_replace(NEW.role,'^[[:space:]]+|[[:space:]]+$','','g'));
 RETURN NEW;
END $$;
CREATE TRIGGER users_casing BEFORE INSERT OR UPDATE ON users
 FOR EACH ROW EXECUTE FUNCTION normalize_user_casing();
UPDATE users SET username=lower(regexp_replace(username,'^[[:space:]]+|[[:space:]]+$','','g'))
 WHERE username IS DISTINCT FROM lower(regexp_replace(username,'^[[:space:]]+|[[:space:]]+$','','g'));

CREATE OR REPLACE FUNCTION normalize_vehicle_inputs() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.asset_code := regexp_replace(NEW.asset_code,'^[[:space:]]+|[[:space:]]+$','','g');
 NEW.registration_number := upper(NULLIF(regexp_replace(NEW.registration_number,'^[[:space:]]+|[[:space:]]+$','','g'),''));
 NEW.brand := upper(regexp_replace(NEW.brand,'^[[:space:]]+|[[:space:]]+$','','g'));
 NEW.model := regexp_replace(NEW.model,'^[[:space:]]+|[[:space:]]+$','','g');
 NEW.notes := regexp_replace(NEW.notes,'^[[:space:]]+|[[:space:]]+$','','g');
 RETURN NEW;
END $$;
UPDATE vehicles SET registration_number=upper(registration_number),brand=upper(brand)
 WHERE registration_number IS DISTINCT FROM upper(registration_number) OR brand IS DISTINCT FROM upper(brand);

CREATE FUNCTION normalize_document_type_casing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.code := upper(regexp_replace(NEW.code,'^[[:space:]]+|[[:space:]]+$','','g'));
 NEW.name := upper(regexp_replace(NEW.name,'^[[:space:]]+|[[:space:]]+$','','g'));
 RETURN NEW;
END $$;
CREATE TRIGGER document_types_casing BEFORE INSERT OR UPDATE ON document_types
 FOR EACH ROW EXECUTE FUNCTION normalize_document_type_casing();
UPDATE document_types SET name=upper(name) WHERE name IS DISTINCT FROM upper(name);

CREATE FUNCTION normalize_part_brand_casing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.brand := upper(NULLIF(regexp_replace(NEW.brand,'^[[:space:]]+|[[:space:]]+$','','g'),''));
 RETURN NEW;
END $$;
CREATE TRIGGER maintenance_parts_brand_casing BEFORE INSERT OR UPDATE ON maintenance_parts
 FOR EACH ROW EXECUTE FUNCTION normalize_part_brand_casing();
UPDATE maintenance_parts SET brand=upper(brand) WHERE brand IS DISTINCT FROM upper(brand);
