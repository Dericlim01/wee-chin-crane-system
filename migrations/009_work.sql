INSERT INTO permissions VALUES
 ('work.own.record','Record own actual work'),('work.own.read','View own work'),('work.all','View all work'),
 ('work.office','Record and finish work on behalf of workers'),('work.correct','Correct completed work'),
 ('work.void','Void completed work'),('work.history','View work change history');
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE p.name LIKE 'work.%' AND
 (r.name='admin' OR (r.name IN ('clerk','supervisor') AND p.name IN ('work.all','work.office','work.correct','work.history')) OR
 (r.name='worker' AND p.name IN ('work.own.record','work.own.read')) OR (r.name='guest' AND p.name IN ('work.all','work.office')));
CREATE TABLE work_sessions (
 id uuid PRIMARY KEY, job_id uuid NOT NULL REFERENCES jobs(id), worker_id uuid NOT NULL REFERENCES worker_profiles(id),vehicle_id uuid NOT NULL REFERENCES vehicles(id),
 owner_account_id uuid REFERENCES users(id), worker_snapshot jsonb NOT NULL,vehicle_snapshot jsonb NOT NULL,
 actual_start timestamptz NOT NULL,actual_end timestamptz,site text NOT NULL CHECK(length(trim(site)) BETWEEN 1 AND 300),notes text NOT NULL DEFAULT '' CHECK(length(notes)<=4000),
 recorded_as text NOT NULL CHECK(recorded_as IN ('worker','office','guest')),created_by uuid REFERENCES users(id),updated_by uuid REFERENCES users(id),finished_by uuid REFERENCES users(id),finished_as text CHECK(finished_as IN ('worker','office','guest')),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),version integer NOT NULL DEFAULT 1 CHECK(version>0),
 voided_at timestamptz,voided_by uuid REFERENCES users(id),void_reason text,
 CHECK(actual_end IS NULL OR actual_end>actual_start),CHECK(voided_at IS NULL OR (actual_end IS NOT NULL AND length(trim(void_reason)) BETWEEN 1 AND 2000))
);
CREATE UNIQUE INDEX work_one_running ON work_sessions(worker_id) WHERE actual_end IS NULL AND voided_at IS NULL;
CREATE INDEX work_worker_window ON work_sessions(worker_id,actual_start,actual_end) WHERE voided_at IS NULL;
CREATE INDEX work_job ON work_sessions(job_id,actual_start);
CREATE TABLE work_locations (
 id uuid PRIMARY KEY,session_id uuid NOT NULL REFERENCES work_sessions(id),site text NOT NULL CHECK(length(trim(site)) BETWEEN 1 AND 300),
 latitude double precision CHECK(latitude BETWEEN -90 AND 90),longitude double precision CHECK(longitude BETWEEN -180 AND 180),
 recorded_at timestamptz NOT NULL DEFAULT now(),actor_type text NOT NULL CHECK(actor_type IN ('user','guest')),actor_id uuid REFERENCES users(id),
 CHECK((latitude IS NULL)=(longitude IS NULL)),CHECK((actor_type='guest')=(actor_id IS NULL))
);
CREATE TABLE work_requests(scope text NOT NULL,submission_key uuid NOT NULL,action text NOT NULL,payload_hash text NOT NULL,session_id uuid NOT NULL REFERENCES work_sessions(id),result jsonb NOT NULL,PRIMARY KEY(scope,submission_key));
CREATE INDEX work_locations_session ON work_locations(session_id,recorded_at,id);
CREATE INDEX audit_work ON audit_log(target,id DESC) WHERE action LIKE 'work.%';
CREATE FUNCTION protect_work() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Work history cannot be deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (OLD.voided_at IS NOT NULL OR ROW(OLD.job_id,OLD.worker_id,OLD.vehicle_id,OLD.owner_account_id,OLD.worker_snapshot,OLD.vehicle_snapshot,OLD.recorded_as,OLD.created_by) IS DISTINCT FROM ROW(NEW.job_id,NEW.worker_id,NEW.vehicle_id,NEW.owner_account_id,NEW.worker_snapshot,NEW.vehicle_snapshot,NEW.recorded_as,NEW.created_by)) THEN RAISE EXCEPTION 'Work identity is immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER work_history BEFORE UPDATE OR DELETE ON work_sessions FOR EACH ROW EXECUTE FUNCTION protect_work();
CREATE TRIGGER work_location_history BEFORE UPDATE OR DELETE ON work_locations FOR EACH ROW EXECUTE FUNCTION immutable_repair_note();
