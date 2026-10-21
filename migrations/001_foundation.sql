CREATE TABLE roles (name text PRIMARY KEY);
INSERT INTO roles VALUES ('admin'),('supervisor'),('clerk'),('worker'),('guest');
CREATE TABLE permissions (name text PRIMARY KEY, description text NOT NULL);
INSERT INTO permissions VALUES
 ('app.access','Open the company workspace'),
 ('users.manage','Manage company accounts'),
 ('roles.manage','Configure role permissions'),
 ('settings.manage','Change login requirements'),
 ('audit.read','Read the audit log'),
 ('vehicles.read','View vehicles (Phase 2)'),
 ('vehicles.write','Edit vehicles (Phase 2)'),
 ('documents.read','View documents (Phase 3)'),
 ('documents.write','Edit documents (Phase 3)');
CREATE TABLE role_permissions (role text REFERENCES roles(name), permission text REFERENCES permissions(name), PRIMARY KEY(role,permission));
INSERT INTO role_permissions SELECT 'admin', name FROM permissions;
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE r.name <> 'admin' AND p.name IN ('app.access','vehicles.read','documents.read');
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p WHERE r.name IN ('supervisor','clerk') AND p.name IN ('vehicles.write','documents.write');
CREATE TABLE users (id uuid PRIMARY KEY, username text UNIQUE NOT NULL, display_name text NOT NULL, password_hash text NOT NULL, role text NOT NULL REFERENCES roles(name) CHECK(role <> 'guest'), active boolean NOT NULL DEFAULT true, session_version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE security_settings (id integer PRIMARY KEY CHECK(id=1), login_required boolean NOT NULL DEFAULT true);
INSERT INTO security_settings(id) VALUES(1);
CREATE TABLE session (sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamp(6) NOT NULL);
CREATE INDEX session_expire_idx ON session(expire);
CREATE TABLE login_attempts (key text PRIMARY KEY, attempts integer NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE audit_log (id bigserial PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), actor_type text NOT NULL CHECK(actor_type IN ('user','guest','system')), actor_id uuid, action text NOT NULL, target text, details jsonb NOT NULL DEFAULT '{}');
