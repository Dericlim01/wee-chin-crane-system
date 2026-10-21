INSERT INTO permissions VALUES
 ('reports.office.read','View office working reports'),
 ('reports.own.read','View own working reports'),
 ('reports.office.export','Export office working reports'),
 ('reports.own.export','Export own working reports');
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p
 WHERE p.name LIKE 'reports.%' AND
 ((r.name IN ('admin','clerk','supervisor') AND p.name LIKE 'reports.office.%') OR
  (r.name='worker' AND p.name LIKE 'reports.own.%'));
-- Reports overlap actual windows; own reports additionally restrict immutable ownership.
CREATE INDEX work_report_window ON work_sessions(actual_end,actual_start) WHERE voided_at IS NULL;
CREATE INDEX work_report_owner ON work_sessions(owner_account_id,actual_end,actual_start) WHERE voided_at IS NULL;
