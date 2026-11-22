ALTER TABLE vehicle_types ADD COLUMN capacity_unit text NOT NULL DEFAULT 'tonnes'
 CHECK(capacity_unit IN ('tonnes','metres'));
ALTER TABLE vehicles ADD COLUMN working_height_metres numeric
 CHECK(working_height_metres > 0 AND working_height_metres <= 1000000);

-- Tonnes and metres stay in separate columns; existing values are never reinterpreted.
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
 RETURN NEW;
END $$;
DROP TRIGGER vehicles_type_capacity ON vehicles;
CREATE TRIGGER vehicles_type_capacity BEFORE INSERT OR UPDATE OF type,capacity_tonnes,working_height_metres ON vehicles
 FOR EACH ROW EXECUTE FUNCTION validate_vehicle_type_capacity();

CREATE OR REPLACE FUNCTION protect_vehicle_type_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.has_lifting_capacity AND
  (NOT NEW.has_lifting_capacity OR OLD.capacity_unit<>NEW.capacity_unit) AND
  EXISTS(SELECT 1 FROM vehicles WHERE type=OLD.code AND
   (capacity_tonnes IS NOT NULL OR working_height_metres IS NOT NULL)) THEN
  RAISE EXCEPTION 'This type has vehicles with recorded measurements' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER vehicle_types_capacity ON vehicle_types;
CREATE TRIGGER vehicle_types_capacity BEFORE UPDATE OF has_lifting_capacity,capacity_unit ON vehicle_types
 FOR EACH ROW EXECUTE FUNCTION protect_vehicle_type_capacity();
