INSERT INTO permissions VALUES ('reminders.read','View document expiry reminders'),('reminders.acknowledge','Mark expiry reminders read for your account');
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p
 WHERE r.name IN ('admin','clerk','supervisor') AND p.name IN ('reminders.read','reminders.acknowledge');

ALTER TABLE document_terms ADD COLUMN expiry_revision integer NOT NULL DEFAULT 1 CHECK(expiry_revision>0);
CREATE TABLE expiry_reminders (
 id uuid PRIMARY KEY,
 term_id uuid NOT NULL REFERENCES document_terms(id),
 expiry_revision integer NOT NULL CHECK(expiry_revision>0),
 kind text NOT NULL CHECK(kind IN ('due_14','due_7','expires_today','expired')),
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 evaluated_on date NOT NULL,
 UNIQUE(term_id,expiry_revision,kind)
);
CREATE INDEX expiry_reminders_active ON expiry_reminders(term_id) WHERE active;
CREATE TABLE reminder_reads (
 reminder_id uuid REFERENCES expiry_reminders(id), user_id uuid REFERENCES users(id),
 read_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(reminder_id,user_id)
);
CREATE INDEX reminder_reads_user ON reminder_reads(user_id,reminder_id);

-- Invalidation participates in the existing vehicle/document/audit transactions.
CREATE FUNCTION revise_document_expiry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.expiry_date IS DISTINCT FROM OLD.expiry_date THEN
   NEW.expiry_revision := OLD.expiry_revision+1;
 ELSE NEW.expiry_revision := OLD.expiry_revision;
 END IF;
 IF NEW.expiry_revision<>OLD.expiry_revision OR NEW.is_current IS DISTINCT FROM OLD.is_current THEN
   UPDATE expiry_reminders SET active=false WHERE term_id=OLD.id AND active;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER document_expiry_revision BEFORE UPDATE ON document_terms FOR EACH ROW EXECUTE FUNCTION revise_document_expiry();
CREATE FUNCTION invalidate_applicability_reminders() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.applicability IS DISTINCT FROM OLD.applicability THEN
   UPDATE expiry_reminders SET active=false WHERE term_id IN (SELECT id FROM document_terms WHERE vehicle_id=NEW.vehicle_id AND type_code=NEW.type_code) AND active;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER applicability_reminder_invalidation AFTER UPDATE ON vehicle_document_settings FOR EACH ROW EXECUTE FUNCTION invalidate_applicability_reminders();
CREATE FUNCTION invalidate_archived_reminders() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
   UPDATE expiry_reminders SET active=false WHERE term_id IN (SELECT id FROM document_terms WHERE vehicle_id=NEW.id) AND active;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vehicle_reminder_invalidation AFTER UPDATE ON vehicles FOR EACH ROW EXECUTE FUNCTION invalidate_archived_reminders();
