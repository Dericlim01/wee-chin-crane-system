-- Preserve append order even when server timestamps are identical.
ALTER TABLE work_locations ADD COLUMN sequence bigint GENERATED ALWAYS AS IDENTITY;
CREATE UNIQUE INDEX work_location_sequence ON work_locations(sequence);
CREATE INDEX work_location_append_order ON work_locations(session_id,sequence);
