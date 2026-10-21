INSERT INTO permissions VALUES
 ('jobs.all','View all office jobs'),('jobs.own','View your assigned jobs'),
 ('jobs.edit','Create and edit job details'),('jobs.schedule','Schedule jobs and assign resources'),
 ('jobs.cancel','Cancel jobs'),('jobs.history','View job change history'),('workers.manage','Manage worker profiles');
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p
 WHERE p.name IN ('jobs.all','jobs.own','jobs.edit','jobs.schedule','jobs.cancel','jobs.history','workers.manage') AND
 (r.name='admin' OR (r.name IN ('clerk','supervisor') AND p.name NOT IN ('jobs.cancel','jobs.own')) OR
 (r.name='worker' AND p.name='jobs.own') OR (r.name='guest' AND p.name IN ('jobs.all','jobs.edit','jobs.schedule')));
CREATE TABLE worker_profiles (
 id uuid PRIMARY KEY,code text NOT NULL CHECK(length(trim(code)) BETWEEN 1 AND 64),
 display_name text NOT NULL CHECK(length(trim(display_name)) BETWEEN 1 AND 100),active boolean NOT NULL DEFAULT true,
 account_id uuid UNIQUE REFERENCES users(id),version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid REFERENCES users(id),updated_by uuid REFERENCES users(id),
 CHECK(code=trim(code)),CHECK(display_name=trim(display_name))
);
CREATE UNIQUE INDEX worker_code_unique ON worker_profiles(lower(code));
CREATE SEQUENCE job_reference_seq;
CREATE TABLE jobs (
 id uuid PRIMARY KEY,reference text NOT NULL UNIQUE DEFAULT ('JB-'||lpad(nextval('job_reference_seq')::text,8,'0')),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 2000),customer_name text NOT NULL DEFAULT '' CHECK(length(customer_name)<=200),
 customer_contact text NOT NULL DEFAULT '' CHECK(length(customer_contact)<=500),site text NOT NULL CHECK(length(trim(site)) BETWEEN 1 AND 300),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=4000),planned_start timestamptz,planned_end timestamptz,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','scheduled','cancelled')),
 cancellation_reason text,cancelled_at timestamptz,cancelled_by uuid REFERENCES users(id),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 created_by uuid REFERENCES users(id),updated_by uuid REFERENCES users(id),
 CHECK(planned_start IS NULL OR planned_end IS NULL OR planned_end>planned_start),
 CHECK(state<>'scheduled' OR (planned_start IS NOT NULL AND planned_end IS NOT NULL)),
 CHECK((state='cancelled' AND length(trim(cancellation_reason)) BETWEEN 1 AND 2000 AND cancelled_at IS NOT NULL) OR
 (state<>'cancelled' AND cancellation_reason IS NULL AND cancelled_at IS NULL))
);
CREATE TABLE job_workers (
 job_id uuid REFERENCES jobs(id),worker_id uuid REFERENCES worker_profiles(id),identity_snapshot jsonb NOT NULL,
 PRIMARY KEY(job_id,worker_id)
);
CREATE TABLE job_vehicles (
 job_id uuid REFERENCES jobs(id),vehicle_id uuid REFERENCES vehicles(id),identity_snapshot jsonb NOT NULL,
 PRIMARY KEY(job_id,vehicle_id)
);
-- Reservations are replaced only inside the job transaction, under a planning lock and resource row locks.
CREATE TABLE job_worker_reservations (
 job_id uuid REFERENCES jobs(id),worker_id uuid REFERENCES worker_profiles(id),starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 PRIMARY KEY(job_id,worker_id),FOREIGN KEY(job_id,worker_id) REFERENCES job_workers(job_id,worker_id),CHECK(ends_at>starts_at)
);
CREATE TABLE job_vehicle_reservations (
 job_id uuid REFERENCES jobs(id),vehicle_id uuid REFERENCES vehicles(id),starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL,
 PRIMARY KEY(job_id,vehicle_id),FOREIGN KEY(job_id,vehicle_id) REFERENCES job_vehicles(job_id,vehicle_id),CHECK(ends_at>starts_at)
);
CREATE INDEX job_worker_window ON job_worker_reservations(worker_id,starts_at,ends_at);
CREATE INDEX job_vehicle_window ON job_vehicle_reservations(vehicle_id,starts_at,ends_at);
CREATE INDEX jobs_agenda ON jobs(planned_start,id);
CREATE INDEX audit_jobs ON audit_log(target,id DESC) WHERE action LIKE 'job.%';
CREATE FUNCTION protect_planning_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Planning records cannot be deleted' USING ERRCODE='23514'; END IF;
 IF TG_TABLE_NAME='jobs' AND OLD.state='cancelled' THEN RAISE EXCEPTION 'Cancelled jobs are read only' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER jobs_no_delete BEFORE UPDATE OR DELETE ON jobs FOR EACH ROW EXECUTE FUNCTION protect_planning_history();
CREATE TRIGGER workers_no_delete BEFORE DELETE ON worker_profiles FOR EACH ROW EXECUTE FUNCTION protect_planning_history();
