ALTER TABLE jobs
 ADD COLUMN hire_type text NOT NULL DEFAULT 'daily' CHECK(hire_type IN ('daily','monthly')),
 ADD COLUMN assignment_periods jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(assignment_periods)='array');

-- A resource can return to the same monthly job after a replacement.
ALTER TABLE job_worker_reservations DROP CONSTRAINT job_worker_reservations_pkey;
ALTER TABLE job_worker_reservations ADD PRIMARY KEY(job_id,worker_id,starts_at);
ALTER TABLE job_vehicle_reservations DROP CONSTRAINT job_vehicle_reservations_pkey;
ALTER TABLE job_vehicle_reservations ADD PRIMARY KEY(job_id,vehicle_id,starts_at);
