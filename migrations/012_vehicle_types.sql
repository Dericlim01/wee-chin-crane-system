CREATE TABLE vehicle_types (
 code text PRIMARY KEY CHECK(code ~ '^[a-z][a-z0-9_]{0,39}$'),
 name text NOT NULL CHECK(name=trim(name) AND length(name) BETWEEN 1 AND 80),
 has_lifting_capacity boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX vehicle_types_name_unique ON vehicle_types(lower(name));
INSERT INTO vehicle_types(code,name,has_lifting_capacity) VALUES
 ('crane','Crane',true),('truck','Truck',false),('pickup','Pickup / Hilux',false),
 ('forklift','Forklift',false),('other','Other',false);

-- Preserve existing type codes, records, document defaults, permissions and snapshots.
ALTER TABLE vehicles DROP CONSTRAINT vehicles_type_check;
DO $$ DECLARE constraint_name text;
BEGIN
 FOR constraint_name IN
  SELECT conname FROM pg_constraint
  WHERE conrelid='vehicles'::regclass AND contype='c'
   AND conkey @> ARRAY[
    (SELECT attnum FROM pg_attribute WHERE attrelid='vehicles'::regclass AND attname='type'),
    (SELECT attnum FROM pg_attribute WHERE attrelid='vehicles'::regclass AND attname='capacity_tonnes')
   ]::smallint[]
 LOOP EXECUTE format('ALTER TABLE vehicles DROP CONSTRAINT %I',constraint_name); END LOOP;
END $$;
ALTER TABLE vehicles ADD CONSTRAINT vehicles_type_fkey FOREIGN KEY(type) REFERENCES vehicle_types(code);

-- A shared type-row lock serializes vehicle writes against type configuration changes.
CREATE FUNCTION validate_vehicle_type_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE category vehicle_types%ROWTYPE;
BEGIN
 SELECT * INTO category FROM vehicle_types WHERE code=NEW.type FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown vehicle type' USING ERRCODE='23503'; END IF;
 IF NEW.capacity_tonnes IS NOT NULL AND NOT category.has_lifting_capacity THEN
  RAISE EXCEPTION 'Vehicle type does not support lifting capacity' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vehicles_type_capacity BEFORE INSERT OR UPDATE OF type,capacity_tonnes ON vehicles
 FOR EACH ROW EXECUTE FUNCTION validate_vehicle_type_capacity();

CREATE FUNCTION protect_vehicle_type_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.has_lifting_capacity AND NOT NEW.has_lifting_capacity AND
  EXISTS(SELECT 1 FROM vehicles WHERE type=OLD.code AND capacity_tonnes IS NOT NULL) THEN
  RAISE EXCEPTION 'This type has vehicles with recorded lifting capacity' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vehicle_types_capacity BEFORE UPDATE OF has_lifting_capacity ON vehicle_types
 FOR EACH ROW EXECUTE FUNCTION protect_vehicle_type_capacity();
