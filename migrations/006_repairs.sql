INSERT INTO permissions VALUES
 ('repairs.read','View repair cases'),('repairs.create','Create repair cases'),
 ('repairs.edit','Correct active cases and maintenance links'),('repairs.notes','Add repair progress notes'),
 ('repairs.transition','Start or complete repairs'),('repairs.cancel','Cancel repair cases'),('repairs.history','View repair change history');
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE p.name LIKE 'repairs.%' AND
 (r.name='admin' OR (r.name IN ('clerk','supervisor') AND p.name<>'repairs.cancel') OR
 (r.name='worker' AND p.name='repairs.read') OR (r.name='guest' AND p.name NOT IN ('repairs.cancel','repairs.history')));
CREATE SEQUENCE repair_reference_seq;
CREATE TABLE repair_cases (
 id uuid PRIMARY KEY, vehicle_id uuid NOT NULL REFERENCES vehicles(id),
 reference text NOT NULL UNIQUE DEFAULT ('RP-'||lpad(nextval('repair_reference_seq')::text,8,'0')),
 problem_summary text NOT NULL CHECK(length(trim(problem_summary)) BETWEEN 1 AND 2000),
 reported_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'reported' CHECK(state IN ('reported','in_progress','completed','cancelled')),
 workshop text CHECK(workshop IS NULL OR length(trim(workshop)) BETWEEN 1 AND 200),
 expected_completion date CHECK(expected_completion BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
 started_at timestamptz, closed_at timestamptz,
 resolution_summary text, cancellation_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid REFERENCES users(id),updated_by uuid REFERENCES users(id),
 started_by uuid REFERENCES users(id),closed_by uuid REFERENCES users(id),version integer NOT NULL DEFAULT 1 CHECK(version>0),
 CHECK(started_at IS NULL OR started_at>=reported_at),CHECK(closed_at IS NULL OR closed_at>=COALESCE(started_at,reported_at)),
 CHECK(expected_completion IS NULL OR expected_completion >= (reported_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date),
 CHECK((state='reported' AND started_at IS NULL AND closed_at IS NULL) OR (state='in_progress' AND started_at IS NOT NULL AND closed_at IS NULL) OR (state IN ('completed','cancelled') AND closed_at IS NOT NULL)),
 CHECK((state='completed' AND resolution_summary IS NOT NULL AND length(trim(resolution_summary)) BETWEEN 1 AND 2000) OR (state<>'completed' AND resolution_summary IS NULL)),
 CHECK((state='cancelled' AND cancellation_reason IS NOT NULL AND length(trim(cancellation_reason)) BETWEEN 1 AND 2000) OR (state<>'cancelled' AND cancellation_reason IS NULL))
);
CREATE FUNCTION repair_reported_date() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.reported_at>statement_timestamp() THEN RAISE EXCEPTION 'Reported time cannot be in the future' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER repair_reported_date BEFORE INSERT OR UPDATE ON repair_cases FOR EACH ROW EXECUTE FUNCTION repair_reported_date();
CREATE TABLE repair_progress (
 id uuid PRIMARY KEY,case_id uuid NOT NULL REFERENCES repair_cases(id),
 note text NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now(),actor_id uuid REFERENCES users(id),
 actor_type text NOT NULL CHECK(actor_type IN ('user','guest')),CHECK((actor_type='guest')=(actor_id IS NULL))
);
CREATE FUNCTION immutable_repair_note() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 RAISE EXCEPTION 'Progress notes are append-only' USING ERRCODE='23514';
END $$;
CREATE TRIGGER repair_progress_immutable BEFORE UPDATE OR DELETE ON repair_progress FOR EACH ROW EXECUTE FUNCTION immutable_repair_note();
CREATE TABLE repair_maintenance (
 case_id uuid NOT NULL REFERENCES repair_cases(id),maintenance_id uuid NOT NULL REFERENCES maintenance_records(id),
 linked_at timestamptz NOT NULL DEFAULT now(),linked_by uuid REFERENCES users(id),PRIMARY KEY(case_id,maintenance_id)
);
CREATE INDEX repair_active_vehicle ON repair_cases(vehicle_id) WHERE state IN ('reported','in_progress');
CREATE INDEX repair_reported ON repair_cases(reported_at DESC,id);
CREATE INDEX repair_progress_case ON repair_progress(case_id,created_at,id);
CREATE INDEX repair_audit ON audit_log(target,id DESC) WHERE action LIKE 'repair.%';

CREATE FUNCTION repair_maintenance_same_vehicle() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (SELECT vehicle_id FROM repair_cases WHERE id=NEW.case_id) IS DISTINCT FROM
 (SELECT vehicle_id FROM maintenance_records WHERE id=NEW.maintenance_id) THEN
 RAISE EXCEPTION 'Maintenance must belong to the repair vehicle' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER repair_maintenance_same_vehicle BEFORE INSERT OR UPDATE ON repair_maintenance FOR EACH ROW EXECUTE FUNCTION repair_maintenance_same_vehicle();
