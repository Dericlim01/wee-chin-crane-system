# Recovery boundaries for the selected baseline

Consolidated 14 November 2026. Application source is 9abc7e243bfee2ee1aec2f3359e60dd58c3503cf. This document grants no database access, backup, restore, migration, extension, privilege or startup authority.

## Source preservation is not database recovery

The later dirty main directory was preserved in a protected external archive with per-file SHA-256 verification. It includes source, configuration, tests, snapshots and fixture evidence. The owner explicitly approved excluding existing .local/pgdata, which remains untouched in place because a PostgreSQL PID marker was present. This archive is not a transaction-consistent database backup and must not be used as one.

Do not copy the archive into Git. It contains private configuration and potentially sensitive fixture/history material. Keep its access restricted; arrange encrypted/off-device custody separately if required. The active source was consolidated to the accepted application baseline. Git history was not reset. The real environment file remains unchanged and ignored; the existing database was not accessed or migrated.

## What the baseline implements

The selected source contains the older v1 backup/restore tools, not the later target-attested v2 review/receipt/journal implementation. The old restore creates a new fleet_restore_* database, clears copied sessions/login attempts after restore and can leave a partial database on failure. Checksums are integrity checks, not source authentication or proof of complete restoration.

The baseline migration runner applies pending SQL transactionally and the Docker start wrapper invokes it automatically. Host dev/npm start do not migrate, but do start reminders and cleanup that write data.

Do not run any of these against existing company/development data. Do not infer a supported production recovery procedure from the presence of old scripts. Legacy Windows ACL, target binding, environment handling and crash/durability limitations have not been requalified.

## Preserved later security findings

The preserved later candidate's cross-process recovery completion gate remains blocked after process loss; observation design does not recreate its private acknowledgement. Returning application source to this baseline does not resolve or waive that finding.

Retain independent target/candidate/hash review, explicit database authorization, protected backup storage, controlled environments, new-target restore rehearsal, partial/uncertain-state preservation and separately approved source migration. Never fake a ledger, manually patch a missing column, overwrite an original database or retry an uncertain operation.

Windows remains authoritative for source evidence. Pi statements/signatures do not establish truthful measurements. Independent Windows verification and distinct source/broker/collector signing purposes remain design boundaries. Stage 1/2.1 diagnostics retain authority: none and continuation: blocked in the preserved candidate. Stage 2.3 is not implemented here and remains NOT AUTHORIZED.

## Permitted next review

Review this workspace and its documented database-free and disposable integration results. A future disposable testing setup must be separately identified and approved as described in [docs/environments.md](docs/environments.md). Existing data requires its own target-specific recovery procedure and tested compatible backup, not this baseline's older recipe.

The 12 November baseline preparation performed no database operation. The 14 November consolidation verification initialized and tested only a fresh disposable integration database and cleaned its owned resources. No existing database connection, company migration, production backup/restore or manual application startup was performed. Failed-argument recovery-tool guard tests used only synthetic temporary files and did not invoke PostgreSQL.

## Historical material

The selected commit's prior recovery/deployment text, including historical results and withdrawn command examples, is retained in [the baseline operational archive](docs/archive/baseline-operational-notes-9abc7e2.md). Every archived line is explicitly historical and non-executable. The original dirty candidate's newer runbook remains preserved outside this worktree. Do not combine commands from the two versions.
