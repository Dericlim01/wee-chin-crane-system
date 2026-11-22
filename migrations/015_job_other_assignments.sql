ALTER TABLE jobs
 ADD COLUMN worker_others boolean NOT NULL DEFAULT false,
 ADD COLUMN worker_other_details text NOT NULL DEFAULT '' CHECK(length(worker_other_details)<=2000),
 ADD COLUMN vehicle_others boolean NOT NULL DEFAULT false,
 ADD COLUMN vehicle_other_details text NOT NULL DEFAULT '' CHECK(length(vehicle_other_details)<=2000),
 ADD CONSTRAINT jobs_worker_other_details CHECK(worker_others OR worker_other_details=''),
 ADD CONSTRAINT jobs_vehicle_other_details CHECK(vehicle_others OR vehicle_other_details='');
