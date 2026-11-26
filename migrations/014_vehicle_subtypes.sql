-- Type-specific choices are data. New vehicle types need no application-code changes.
CREATE FUNCTION valid_vehicle_variant_options(options text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT COALESCE(array_ndims(options),1)=1 AND cardinality(options)<=30
  AND NOT EXISTS(SELECT 1 FROM unnest(options) item
   WHERE item IS NULL OR item<>trim(item) OR length(item) NOT BETWEEN 1 AND 80)
  AND NOT EXISTS(SELECT 1 FROM unnest(options) item GROUP BY lower(item) HAVING count(*)>1)
$$;
ALTER TABLE vehicle_types
 ADD COLUMN variant_label text NOT NULL DEFAULT 'Subtype'
  CHECK(variant_label=trim(variant_label) AND length(variant_label) BETWEEN 1 AND 60),
 ADD COLUMN variant_options text[] NOT NULL DEFAULT '{}'
  CHECK(valid_vehicle_variant_options(variant_options));
ALTER TABLE vehicles ADD COLUMN variant text
 CHECK(variant IS NULL OR (variant=trim(variant) AND length(variant) BETWEEN 1 AND 80));

CREATE OR REPLACE FUNCTION validate_vehicle_type_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE category vehicle_types%ROWTYPE;
BEGIN
 SELECT * INTO category FROM vehicle_types WHERE code=NEW.type FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown vehicle type' USING ERRCODE='23503'; END IF;
 IF NEW.capacity_tonnes IS NOT NULL AND
  (NOT category.has_lifting_capacity OR category.capacity_unit<>'tonnes') THEN
  RAISE EXCEPTION 'Vehicle type does not support capacity in tonnes' USING ERRCODE='23514';
 END IF;
 IF NEW.working_height_metres IS NOT NULL AND
  (NOT category.has_lifting_capacity OR category.capacity_unit<>'metres') THEN
  RAISE EXCEPTION 'Vehicle type does not support working height in metres' USING ERRCODE='23514';
 END IF;
 IF NEW.variant IS NOT NULL AND NOT (NEW.variant=ANY(category.variant_options)) THEN
  RAISE EXCEPTION 'Choose a configured subtype for this vehicle type' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER vehicles_type_capacity ON vehicles;
CREATE TRIGGER vehicles_type_capacity BEFORE INSERT OR UPDATE OF type,capacity_tonnes,working_height_metres,variant ON vehicles
 FOR EACH ROW EXECUTE FUNCTION validate_vehicle_type_capacity();

CREATE OR REPLACE FUNCTION protect_vehicle_type_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.has_lifting_capacity AND
  (NOT NEW.has_lifting_capacity OR OLD.capacity_unit<>NEW.capacity_unit) AND
  EXISTS(SELECT 1 FROM vehicles WHERE type=OLD.code AND
   (capacity_tonnes IS NOT NULL OR working_height_metres IS NOT NULL)) THEN
  RAISE EXCEPTION 'This type has vehicles with recorded measurements' USING ERRCODE='23514';
 END IF;
 IF OLD.variant_options IS DISTINCT FROM NEW.variant_options AND
  EXISTS(SELECT 1 FROM vehicles WHERE type=OLD.code AND variant IS NOT NULL
   AND NOT (variant=ANY(NEW.variant_options))) THEN
  RAISE EXCEPTION 'This type has vehicles with recorded subtypes' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER vehicle_types_capacity ON vehicle_types;
CREATE TRIGGER vehicle_types_capacity BEFORE UPDATE OF has_lifting_capacity,capacity_unit,variant_options ON vehicle_types
 FOR EACH ROW EXECUTE FUNCTION protect_vehicle_type_capacity();
