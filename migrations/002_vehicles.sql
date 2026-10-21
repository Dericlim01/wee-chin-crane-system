-- Split the Phase 1 reserved write permission without losing existing grants.
UPDATE permissions SET description='View vehicle records' WHERE name='vehicles.read';
INSERT INTO permissions(name,description) VALUES
 ('vehicles.create','Create vehicle records'),
 ('vehicles.edit','Edit active vehicle records'),
 ('vehicles.archive','Archive vehicle records'),
 ('vehicles.restore','Restore archived vehicle records'),
 ('vehicles.history','Read vehicle change history');
INSERT INTO role_permissions(role,permission)
 SELECT role,p.name FROM role_permissions CROSS JOIN permissions p
 WHERE permission='vehicles.write' AND p.name IN ('vehicles.create','vehicles.edit')
 ON CONFLICT DO NOTHING;
DELETE FROM role_permissions WHERE permission='vehicles.write';
DELETE FROM permissions WHERE name='vehicles.write';
INSERT INTO role_permissions(role,permission)
 SELECT r.name,p.name FROM roles r CROSS JOIN permissions p
 WHERE (r.name='admin' AND p.name LIKE 'vehicles.%')
 OR (r.name IN ('clerk','supervisor','guest') AND p.name IN ('vehicles.create','vehicles.edit'))
 OR (r.name IN ('clerk','supervisor') AND p.name='vehicles.history')
 ON CONFLICT DO NOTHING;

CREATE TABLE vehicles (
 id uuid PRIMARY KEY,
 asset_code text NOT NULL CHECK(length(asset_code) BETWEEN 1 AND 64),
 registration_number text CHECK(registration_number IS NULL OR length(registration_number) BETWEEN 1 AND 32),
 type text NOT NULL CHECK(type IN ('crane','truck','pickup','forklift','other')),
 brand text NOT NULL CHECK(length(brand) BETWEEN 1 AND 100),
 model text NOT NULL CHECK(length(model) BETWEEN 1 AND 100),
 capacity_tonnes numeric CHECK(capacity_tonnes > 0 AND capacity_tonnes <= 1000000),
 operational_status text NOT NULL CHECK(operational_status IN ('available','working','under_repair','out_of_service')),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=4000),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid REFERENCES users(id),
 updated_by uuid REFERENCES users(id),
 archived_at timestamptz,
 archived_by uuid REFERENCES users(id),
 version integer NOT NULL DEFAULT 1 CHECK(version > 0),
 CHECK(type='crane' OR capacity_tonnes IS NULL),
 CHECK(archived_at IS NOT NULL OR archived_by IS NULL)
);
-- Database normalization also protects inserts outside the HTTP API.
CREATE FUNCTION normalize_vehicle_inputs() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.asset_code := regexp_replace(NEW.asset_code,'^[[:space:]]+|[[:space:]]+$','','g');
 NEW.registration_number := NULLIF(regexp_replace(NEW.registration_number,'^[[:space:]]+|[[:space:]]+$','','g'),'');
 NEW.brand := regexp_replace(NEW.brand,'^[[:space:]]+|[[:space:]]+$','','g');
 NEW.model := regexp_replace(NEW.model,'^[[:space:]]+|[[:space:]]+$','','g');
 NEW.notes := regexp_replace(NEW.notes,'^[[:space:]]+|[[:space:]]+$','','g');
 RETURN NEW;
END $$;
CREATE TRIGGER vehicles_normalize BEFORE INSERT OR UPDATE ON vehicles FOR EACH ROW EXECUTE FUNCTION normalize_vehicle_inputs();
CREATE UNIQUE INDEX vehicles_asset_code_unique ON vehicles(lower(asset_code));
CREATE UNIQUE INDEX vehicles_registration_unique ON vehicles(lower(registration_number)) WHERE registration_number IS NOT NULL;
CREATE INDEX vehicles_active_type_status ON vehicles(type,operational_status) WHERE archived_at IS NULL;
CREATE INDEX vehicles_updated ON vehicles(updated_at,id);
CREATE INDEX audit_vehicle_history ON audit_log(target,id DESC) WHERE action LIKE 'vehicle.%';
