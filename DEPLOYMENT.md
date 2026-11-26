# Deployment status of the functional baseline

Updated 12 November 2026 for source 9abc7e243bfee2ee1aec2f3359e60dd58c3503cf.

**No deployment is authorized or performed.** This worktree prepares source and documentation for disposable functional testing, not company installation.

## Existing arrangement

React/Vite assets are built into dist/client and served by Nginx. The Express API runs separately; PostgreSQL 17 holds application data and sessions. Only the approved Nginx HTTPS address/port should be published in production. API and database stay private to the Compose network.

The root compose.yaml and deploy/compose.production.yaml preserve the configured external database volume identity. Production uses preloaded immutable image IDs/digests and explicit platform, revision, bind address, credentials and certificate paths. Never merge development/integration definitions into production or print resolved secret-bearing configuration.

The selected Docker startup runs migrations before API startup. No existing database may be selected merely to test that behavior. Deployment/recovery instructions for this baseline have not been approved for company data.

## Required release gates

- Review a clean candidate, exact ordered migration files/hashes, dependencies and image identities.
- Complete isolated current integration, HTTPS/proxy/session/CSRF, persistence and separate-database restore verification.
- Retain the historical ARM64 exec-format failure and distinguish later image/emulation evidence from native Pi execution.
- Verify native Pi OS/architecture/storage, current full stack, reboot/power behavior and dependency compatibility.
- Obtain company LAN/VPN/DNS/firewall decisions, explicit private binding, trusted certificates and renewal tests.
- Verify encrypted off-device recovery, backups, permissions, failure monitoring and operator ownership.
- Obtain real office/worker acceptance and physical-phone checks. Automated viewport emulation is not staff approval.

No new image, container, network, volume, certificate, database or deployment setting was created for this preparation. Docker version inspection alone is not runtime verification.

## Application and data rollback

A source rollback does not roll back data. Never start an old image against an incompatible migrated schema, remove migration ledger rows, run automatic down migrations or delete a volume. Preserve original storage and credentials. Existing-data recovery requires separate authorization and compatible tested restoration, as constrained by [RECOVERY.md](RECOVERY.md).

Use [docs/environments.md](docs/environments.md) for the inspected baseline startup distinctions and proposed disposable testing steps. The commit's former deployment/recovery instructions and dated runtime records are retained as clearly non-executable [historical operational notes](docs/archive/baseline-operational-notes-9abc7e2.md).
