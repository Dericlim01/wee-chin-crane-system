# Server setup: test (UAT) and live

One codebase, one set of images, two separate stacks on one Linux server. Each stack has its own database, passwords and hostname. Your own Nginx handles HTTPS.

This guide does not replace the release checks in [DEPLOYMENT.md](../DEPLOYMENT.md).

## What runs where

| Part | Runs in | Notes |
| --- | --- | --- |
| Frontend | `web` container | Built into the image, served by a small Nginx that also forwards `/api` |
| Backend | `api` container | Express on port 3000, not published |
| Database changes | `migrate` container | Runs before `api` starts, then exits |
| Database | `db` container | PostgreSQL 17, not published, data in a named volume |
| HTTPS, hostnames | The server's Nginx | Forwards to `127.0.0.1:8081` (UAT) and `127.0.0.1:8080` (live) |

All uploaded and entered data is stored in PostgreSQL, so the database backup is the one to protect.

## 1. Prepare the server

Install Docker Engine with the Compose plugin, Git and Nginx. Check:

```bash
docker version
docker compose version
```

Compose must be 2.24 or later. Point both hostnames at the server, and allow only SSH and HTTPS through the firewall. Run the `docker` commands below as a user allowed to use Docker.

## 2. Get the code

```bash
sudo mkdir -p /srv/fleet && sudo chown "$USER" /srv/fleet
git clone <your repository URL> /srv/fleet/app
cd /srv/fleet/app
git rev-parse --short HEAD
```

The last command prints the version, for example `48e4b38`. All later commands run from `/srv/fleet/app`.

## 3. Create the UAT settings

```bash
cp deploy/uat.env.example .env.uat
chmod 600 .env.uat
openssl rand -hex 32    # use for POSTGRES_PASSWORD
openssl rand -hex 32    # use for SESSION_SECRET
nano .env.uat
```

Set `RELEASE_TAG` to the version from step 2, and `FLEET_HOSTNAME` and `APP_ORIGIN` to the UAT address. `.env.uat` is ignored by Git; never commit it. Store a copy of the secrets in a password manager.

Do not export these variable names in your shell: shell variables override the env file.

## 4. Create the database volume

```bash
docker volume create fleet_uat_db
```

## 5. Build and start UAT

```bash
docker compose --env-file .env.uat build
docker compose --env-file .env.uat up -d --no-build --wait
docker compose --env-file .env.uat ps
```

`db`, `api` and `web` should show as healthy. The tables are created automatically.

## 6. Create the first administrator

```bash
docker compose --env-file .env.uat exec api node dist/server/create-admin.js
```

It asks for a username, display name and password (12 characters or more). Create other users from the admin screen.

## 7. Your Nginx

Whatever else you configure, the app needs these:

- HTTPS. Sign-in does not work over plain HTTP.
- `proxy_pass http://127.0.0.1:8081;` for UAT, `8080` for live.
- `proxy_set_header Host $host;` or the app answers `421`.
- `proxy_set_header X-Forwarded-For $remote_addr;` or all users share one sign-in limit.
- `client_max_body_size 600k;` or larger.
- A different hostname for each environment. Two ports on one hostname would mix up logins.

The `web` container already sends the security headers, so do not add them again.

Check from the server before configuring Nginx (use your UAT hostname):

```bash
curl -H "Host: uat.example.com" http://127.0.0.1:8081/api/health
```

It should answer `{"status":"ok"}`. Then open the HTTPS address and sign in.

## 8. Back up the database

```bash
mkdir -p /srv/fleet/backups && chmod 700 /srv/fleet/backups
docker compose --env-file .env.uat exec -T db pg_dump -U fleet -d fleet -Fc > /srv/fleet/backups/uat-$(date +%F-%H%M).dump
ls -lh /srv/fleet/backups
```

Schedule it daily with cron (`crontab -e`). `%` must be escaped there:

```cron
0 2 * * * cd /srv/fleet/app && docker compose --env-file .env.uat exec -T db pg_dump -U fleet -d fleet -Fc > /srv/fleet/backups/uat-$(date +\%F).dump
```

Copy backups to another machine, and delete old ones so the disk does not fill. A backup of 0 bytes means it failed.

Practise a restore at least once during testing. This loads a backup into a spare database and leaves the running one alone:

```bash
docker compose --env-file .env.uat exec -T db createdb -U fleet fleet_restore_check
docker compose --env-file .env.uat exec -T db pg_restore -U fleet -d fleet_restore_check --exit-on-error < /srv/fleet/backups/<file>.dump
docker compose --env-file .env.uat exec -T db psql -U fleet -d fleet_restore_check -c "SELECT count(*) FROM users;"
docker compose --env-file .env.uat exec -T db dropdb -U fleet fleet_restore_check
```

## 9. Update UAT during the test month

1. Back up (step 8). Database changes run automatically at start.
2. Get the new code and note its version:

   ```bash
   git pull --ff-only
   git rev-parse --short HEAD
   ```

3. Set `RELEASE_TAG` in `.env.uat` to the new version.
4. Build and start (step 5), then check sign-in.

Rules:

- Never edit a migration file that has already run. The database records file names only, so the edit is skipped. Add a new numbered file.
- Returning to the old `RELEASE_TAG` restores old code, not the old database. If an update added migrations, the old version refuses to start against them; going back needs the backup.
- Keep the old images until the new version is confirmed.

## 10. Go live

Live uses the images that passed UAT. Do not rebuild.

```bash
cp deploy/prod.env.example .env.prod
chmod 600 .env.prod
nano .env.prod          # same RELEASE_TAG as UAT, new secrets, live hostname
docker volume create fleet_prod_db
docker compose --env-file .env.prod up -d --no-build --wait
docker compose --env-file .env.prod exec api node dist/server/create-admin.js
```

Then add the live server block to Nginx and set up a second backup job using `.env.prod` and `prod-` file names.

Live starts with an empty database. Moving UAT data into live is a separate task to plan before go-live.

For later releases: test on UAT, back up live, change `RELEASE_TAG` in `.env.prod`, then run the `up` command above.

## Everyday commands

Replace `.env.uat` with `.env.prod` for live.

| Task | Command |
| --- | --- |
| Status | `docker compose --env-file .env.uat ps` |
| Logs | `docker compose --env-file .env.uat logs --tail 100 api web` |
| Why start failed | `docker compose --env-file .env.uat logs migrate db` |
| Restart | `docker compose --env-file .env.uat restart api web` |
| Stop (data kept) | `docker compose --env-file .env.uat down` |

Containers restart automatically after a server reboot, as long as Docker starts at boot (`sudo systemctl enable docker`).

Never run `docker volume rm` or `docker system prune --volumes` on this server without checking exactly what will be deleted.
