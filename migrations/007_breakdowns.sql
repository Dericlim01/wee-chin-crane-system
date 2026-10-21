INSERT INTO permissions VALUES
 ('breakdowns.submit','Submit breakdown reports'),('breakdowns.own','View your own breakdown reports'),
 ('breakdowns.all','View all breakdown reports'),('breakdowns.triage','Triage reports and append clarification'),
 ('breakdowns.history','View breakdown change history'),('breakdowns.notifications','View breakdown submission notifications');
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE p.name LIKE 'breakdowns.%' AND
 (r.name='admin' OR (r.name IN ('clerk','supervisor') AND p.name<>'breakdowns.own') OR
 (r.name='worker' AND p.name IN ('breakdowns.submit','breakdowns.own')) OR (r.name='guest' AND p.name='breakdowns.submit'));
CREATE SEQUENCE breakdown_reference_seq;
CREATE TABLE breakdown_reports (
 id uuid PRIMARY KEY,vehicle_id uuid NOT NULL REFERENCES vehicles(id),
 reference text NOT NULL UNIQUE DEFAULT ('BD-'||lpad(nextval('breakdown_reference_seq')::text,8,'0')),
 problem_summary text NOT NULL CHECK(length(trim(problem_summary)) BETWEEN 1 AND 2000),details text NOT NULL DEFAULT '' CHECK(length(details)<=4000),
 site text NOT NULL CHECK(length(trim(site)) BETWEEN 1 AND 300),latitude double precision CHECK(latitude BETWEEN -90 AND 90),longitude double precision CHECK(longitude BETWEEN -180 AND 180),
 CHECK((latitude IS NULL)=(longitude IS NULL)),occurred_at timestamptz NOT NULL,submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),CHECK(occurred_at<=submitted_at),
 actor_type text NOT NULL CHECK(actor_type IN ('user','guest')),reporter_id uuid REFERENCES users(id),CHECK((actor_type='guest')=(reporter_id IS NULL)),
 self_reported_contact text CHECK(length(trim(self_reported_contact)) BETWEEN 1 AND 200),CHECK(actor_type='guest' OR self_reported_contact IS NULL),
 submission_scope text NOT NULL,submission_key uuid NOT NULL,payload_hash text NOT NULL,UNIQUE(submission_scope,submission_key),
 state text NOT NULL DEFAULT 'submitted' CHECK(state IN ('submitted','acknowledged','linked','dismissed')),
 acknowledged_at timestamptz,acknowledged_by uuid REFERENCES users(id),acknowledged_actor text CHECK(acknowledged_actor IN ('user','guest')),
 CHECK(acknowledged_at IS NULL OR acknowledged_at>=submitted_at),
 repair_id uuid REFERENCES repair_cases(id),repair_creation_hash text,
 dismissal_reason text,triaged_at timestamptz,triaged_by uuid REFERENCES users(id),triaged_actor text CHECK(triaged_actor IN ('user','guest')),
 CHECK(triaged_at IS NULL OR triaged_at>=COALESCE(acknowledged_at,submitted_at)),
 CHECK((state='submitted' AND acknowledged_at IS NULL AND triaged_at IS NULL) OR (state='acknowledged' AND acknowledged_at IS NOT NULL AND triaged_at IS NULL) OR (state IN ('linked','dismissed') AND acknowledged_at IS NOT NULL AND triaged_at IS NOT NULL)),
 CHECK((state='linked')=(repair_id IS NOT NULL)),CHECK(repair_creation_hash IS NULL OR state='linked'),
 CHECK((state='dismissed' AND dismissal_reason IS NOT NULL AND length(trim(dismissal_reason)) BETWEEN 1 AND 2000) OR (state<>'dismissed' AND dismissal_reason IS NULL)),
 updated_at timestamptz NOT NULL DEFAULT now(),updated_by uuid REFERENCES users(id),version integer NOT NULL DEFAULT 1 CHECK(version>0)
);
CREATE FUNCTION immutable_breakdown_content() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Breakdown reports cannot be deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND ROW(NEW.vehicle_id,NEW.reference,NEW.problem_summary,NEW.details,NEW.site,NEW.latitude,NEW.longitude,NEW.occurred_at,NEW.submitted_at,NEW.actor_type,NEW.reporter_id,NEW.self_reported_contact,NEW.submission_scope,NEW.submission_key,NEW.payload_hash) IS DISTINCT FROM ROW(OLD.vehicle_id,OLD.reference,OLD.problem_summary,OLD.details,OLD.site,OLD.latitude,OLD.longitude,OLD.occurred_at,OLD.submitted_at,OLD.actor_type,OLD.reporter_id,OLD.self_reported_contact,OLD.submission_scope,OLD.submission_key,OLD.payload_hash) THEN RAISE EXCEPTION 'Submitted content is immutable' USING ERRCODE='23514'; END IF;
 IF NEW.occurred_at>clock_timestamp() THEN RAISE EXCEPTION 'Occurrence cannot be future' USING ERRCODE='23514'; END IF;
 IF NEW.repair_id IS NOT NULL AND NEW.vehicle_id IS DISTINCT FROM (SELECT vehicle_id FROM repair_cases WHERE id=NEW.repair_id) THEN RAISE EXCEPTION 'Repair vehicle must match' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER breakdown_content BEFORE INSERT OR UPDATE OR DELETE ON breakdown_reports FOR EACH ROW EXECUTE FUNCTION immutable_breakdown_content();
CREATE TABLE breakdown_notes(id uuid PRIMARY KEY,report_id uuid NOT NULL REFERENCES breakdown_reports(id),note text NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 2000),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),actor_type text NOT NULL CHECK(actor_type IN ('user','guest')),actor_id uuid REFERENCES users(id),CHECK((actor_type='guest')=(actor_id IS NULL)));
CREATE TRIGGER breakdown_note_immutable BEFORE UPDATE OR DELETE ON breakdown_notes FOR EACH ROW EXECUTE FUNCTION immutable_repair_note();
CREATE TABLE breakdown_notifications(report_id uuid PRIMARY KEY REFERENCES breakdown_reports(id),created_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE TABLE breakdown_notification_reads(report_id uuid REFERENCES breakdown_notifications(report_id),user_id uuid REFERENCES users(id),read_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(report_id,user_id));
CREATE INDEX breakdown_pending_vehicle ON breakdown_reports(vehicle_id) WHERE state IN ('submitted','acknowledged');
CREATE INDEX breakdown_submitted ON breakdown_reports(submitted_at DESC,id);
CREATE INDEX breakdown_reporter ON breakdown_reports(reporter_id,submitted_at DESC);
CREATE INDEX breakdown_notes_report ON breakdown_notes(report_id,created_at,id);
CREATE INDEX breakdown_audit ON audit_log(target,id DESC) WHERE action LIKE 'breakdown.%';
