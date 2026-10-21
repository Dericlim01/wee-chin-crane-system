UPDATE permissions SET description='View current vehicle documents' WHERE name='documents.read';
INSERT INTO permissions VALUES
 ('documents.create','Add first document terms'),('documents.edit','Correct current document terms'),
 ('documents.renew','Renew document terms'),('documents.history','View renewal history'),
 ('documents.applicability','Configure document applicability');
INSERT INTO role_permissions SELECT role,p.name FROM role_permissions CROSS JOIN permissions p
 WHERE permission='documents.write' AND p.name IN ('documents.create','documents.edit','documents.renew') ON CONFLICT DO NOTHING;
DELETE FROM role_permissions WHERE permission='documents.write';
DELETE FROM permissions WHERE name='documents.write';
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE
 (r.name IN ('admin','clerk','supervisor') AND p.name LIKE 'documents.%') OR
 (r.name='guest' AND p.name IN ('documents.read','documents.create','documents.edit','documents.renew')) OR
 (r.name='worker' AND p.name='documents.read') ON CONFLICT DO NOTHING;

CREATE TABLE document_types (code text PRIMARY KEY CHECK(code ~ '^[A-Z][A-Z0-9_]{0,39}$'), name text NOT NULL, sort_order integer NOT NULL DEFAULT 0);
INSERT INTO document_types VALUES ('PMA','PMA',1),('PUSPAKOM','PUSPAKOM',2),('ROAD_TAX','Road tax',3);
CREATE TABLE vehicle_document_settings (
 vehicle_id uuid REFERENCES vehicles(id), type_code text REFERENCES document_types(code),
 applicability text CHECK(applicability IN ('required','not_applicable')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid REFERENCES users(id),
 PRIMARY KEY(vehicle_id,type_code)
);
INSERT INTO vehicle_document_settings(vehicle_id,type_code,applicability)
 SELECT v.id,t.code,CASE WHEN v.type='crane' THEN 'required' ELSE NULL END FROM vehicles v CROSS JOIN document_types t;
CREATE FUNCTION seed_vehicle_document_settings() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO vehicle_document_settings(vehicle_id,type_code,applicability)
 SELECT NEW.id,code,CASE WHEN NEW.type='crane' THEN 'required' ELSE NULL END FROM document_types;
 RETURN NEW;
END $$;
CREATE TRIGGER vehicles_document_defaults AFTER INSERT ON vehicles FOR EACH ROW EXECUTE FUNCTION seed_vehicle_document_settings();
CREATE FUNCTION seed_document_type_settings() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO vehicle_document_settings(vehicle_id,type_code,applicability)
 SELECT id,NEW.code,CASE WHEN type='crane' THEN 'required' ELSE NULL END FROM vehicles;
 RETURN NEW;
END $$;
CREATE TRIGGER document_type_defaults AFTER INSERT ON document_types FOR EACH ROW EXECUTE FUNCTION seed_document_type_settings();

CREATE TABLE document_terms (
 id uuid PRIMARY KEY, vehicle_id uuid NOT NULL, type_code text NOT NULL,
 document_number text CHECK(document_number IS NULL OR length(document_number) BETWEEN 1 AND 100),
 issue_date date CHECK(issue_date IS NULL OR issue_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 expiry_date date NOT NULL CHECK(expiry_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=4000),
 is_current boolean NOT NULL DEFAULT true, previous_term_id uuid UNIQUE,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid REFERENCES users(id), updated_by uuid REFERENCES users(id),
 FOREIGN KEY(vehicle_id,type_code) REFERENCES vehicle_document_settings(vehicle_id,type_code),
 UNIQUE(id,vehicle_id,type_code),
 FOREIGN KEY(previous_term_id,vehicle_id,type_code) REFERENCES document_terms(id,vehicle_id,type_code),
 CHECK(issue_date IS NULL OR issue_date<=expiry_date), CHECK(previous_term_id IS NULL OR previous_term_id<>id)
);
CREATE UNIQUE INDEX document_one_current ON document_terms(vehicle_id,type_code) WHERE is_current;
CREATE INDEX document_renewal_history ON document_terms(vehicle_id,type_code,created_at DESC,id);
CREATE INDEX document_current_expiry ON document_terms(expiry_date) WHERE is_current;
CREATE INDEX audit_document_history ON audit_log(target,id DESC) WHERE action LIKE 'document.%';
