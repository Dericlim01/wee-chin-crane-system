-- Job pricing: one quotation per job (daily rate and OT rate per hour), and per-day charges that
-- override it. A day without a row is charged at the quotation; a stored day can change the day
-- price, record a deduction with its reason, and record OT hours at that day's OT rate.
-- NULL day_rate / ot_rate means "use the quotation", so later quotation changes still apply.
INSERT INTO permissions VALUES
 ('jobs.prices.read','View job quotations and daily charges'),
 ('jobs.prices.edit','Edit job quotations, daily prices, deductions and OT')
ON CONFLICT DO NOTHING;
INSERT INTO role_permissions SELECT r.name,p.name FROM roles r CROSS JOIN permissions p
 WHERE (p.name='jobs.prices.read' AND r.name IN ('admin','supervisor','clerk'))
    OR (p.name='jobs.prices.edit' AND r.name IN ('admin','supervisor'))
ON CONFLICT DO NOTHING;

CREATE TABLE job_quotations (
 job_id uuid PRIMARY KEY REFERENCES jobs(id),
 daily_rate numeric(12,2) CHECK(daily_rate IS NULL OR daily_rate BETWEEN 0 AND 9999999999.99),
 ot_rate numeric(12,2) CHECK(ot_rate IS NULL OR ot_rate BETWEEN 0 AND 9999999999.99),
 reference text NOT NULL DEFAULT '' CHECK(reference=trim(reference) AND length(reference)<=100),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=1000),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES users(id)
);

CREATE TABLE job_day_charges (
 job_id uuid NOT NULL REFERENCES jobs(id),
 work_date date NOT NULL,
 day_rate numeric(12,2) CHECK(day_rate IS NULL OR day_rate BETWEEN 0 AND 9999999999.99),
 deduction numeric(12,2) NOT NULL DEFAULT 0 CHECK(deduction BETWEEN 0 AND 9999999999.99),
 deduction_reason text NOT NULL DEFAULT '' CHECK(length(deduction_reason)<=300),
 ot_hours numeric(5,2) NOT NULL DEFAULT 0 CHECK(ot_hours BETWEEN 0 AND 24),
 ot_rate numeric(12,2) CHECK(ot_rate IS NULL OR ot_rate BETWEEN 0 AND 9999999999.99),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=500),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES users(id),
 PRIMARY KEY(job_id, work_date),
 CHECK(deduction=0 OR length(trim(deduction_reason))>0)
);
