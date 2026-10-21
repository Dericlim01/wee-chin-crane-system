INSERT INTO permissions VALUES
 ('maintenance.read','View completed maintenance and parts'),
 ('maintenance.create','Record completed maintenance'),
 ('maintenance.edit','Correct completed maintenance and parts'),
 ('maintenance.void','Void incorrect maintenance records'),
 ('maintenance.history','View maintenance change history');
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE
 (r.name='admin' AND p.name LIKE 'maintenance.%') OR
 (r.name IN ('clerk','supervisor') AND p.name IN ('maintenance.read','maintenance.create','maintenance.edit','maintenance.history')) OR
 (r.name='worker' AND p.name='maintenance.read') OR
 (r.name='guest' AND p.name IN ('maintenance.read','maintenance.create','maintenance.edit'));
CREATE TABLE maintenance_records (
 id uuid PRIMARY KEY, vehicle_id uuid NOT NULL REFERENCES vehicles(id),
 maintenance_date date NOT NULL CHECK(maintenance_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 category text NOT NULL CHECK(category IN ('service','repair','inspection','other')),
 summary text NOT NULL CHECK(length(trim(summary)) BETWEEN 1 AND 2000),
 workshop text CHECK(workshop IS NULL OR length(trim(workshop)) BETWEEN 1 AND 200),
 odometer_km numeric CHECK(odometer_km>=0 AND odometer_km<=1000000000000),
 operating_hours numeric CHECK(operating_hours>=0 AND operating_hours<=1000000000000),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=4000),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid REFERENCES users(id), updated_by uuid REFERENCES users(id),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 voided_at timestamptz, voided_by uuid REFERENCES users(id), void_reason text,
 CHECK((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL) OR
 (voided_at IS NOT NULL AND length(trim(void_reason)) BETWEEN 1 AND 1000 AND void_reason IS NOT NULL))
);
CREATE FUNCTION completed_maintenance_date() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.maintenance_date>(statement_timestamp() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN
   RAISE EXCEPTION 'Completed maintenance cannot have a future date' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER maintenance_completed_date BEFORE INSERT OR UPDATE ON maintenance_records FOR EACH ROW EXECUTE FUNCTION completed_maintenance_date();
CREATE TABLE maintenance_parts (
 id uuid PRIMARY KEY, maintenance_id uuid NOT NULL REFERENCES maintenance_records(id),
 position integer NOT NULL CHECK(position>=0 AND position<30),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 200),
 brand text CHECK(brand IS NULL OR length(trim(brand)) BETWEEN 1 AND 100),
 part_number text CHECK(part_number IS NULL OR length(trim(part_number)) BETWEEN 1 AND 200),
 quantity numeric NOT NULL CHECK(quantity>0 AND quantity<=1000000000000),
 unit text NOT NULL CHECK(length(trim(unit)) BETWEEN 1 AND 50),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=1000), UNIQUE(maintenance_id,position)
);
CREATE INDEX maintenance_vehicle_date ON maintenance_records(vehicle_id,maintenance_date DESC,id);
CREATE INDEX maintenance_date ON maintenance_records(maintenance_date DESC,id);
CREATE INDEX maintenance_audit ON audit_log(target,id DESC) WHERE action LIKE 'maintenance.%';
