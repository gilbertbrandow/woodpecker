# Deployment

## AWS Costs

Monthly AWS costs reported by the `aws-cost-report` workflow. Updated automatically on the 3rd of each month via a pull request — costs are grouped by service and denominated in USD (AWS billing currency). The **SEK paid** column is filled in manually from the card charge.

| Month | Total (USD) | EC2 | Route 53 | S3 | Registrar | Tax | Other | SEK paid | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 2026-04 | $24.00 | $2.29 | $1.01 | $0.10 | $15.00 | $4.80 | $0.81 | 225.9 | Registrar is one-off cost for domain, the rest is lower because not full month active |
| 2026-05 | $20.71 | $11.12 | $1.03 | — | — | $4.14 | $4.41 | 196.61 | Other is mainly Elastic IP (VPC) |
| 2026-06 | $20.21 | $10.85 | $1.01 | $0.03 | — | $4.04 | $4.28 | 200.75 | |
| 2026-07 | $19.90 | $10.48 | $1.02 | $0.03 | — | $3.98 | $4.38 | 194.91 | |
| 2026-08 | $20.32 | $10.30 | $1.54 | $0.03 | — | $4.07 | $4.38 | 198.95 | |
| 2026-09 | $20.55 | $10.05 | $2.10 | $0.03 | — | $4.12 | $4.25 | 210.78 | |
| 2026-10 | $21.18 | $10.37 | $2.14 | $0.05 | — | $4.24 | $4.38 | 213.69 | |
| 2026-11 | $20.69 | $10.09 | $2.13 | $0.06 | — | $4.14 | $4.26 | 217.51 | |

## Infrastructure

Single EC2 t3.micro in eu-west-1 behind an Elastic IP. Chosen for simplicity and cost (~$10/month).

```text
woodpeckerchess.com → <EC2_ELASTIC_IP> (Elastic IP) → EC2 t3.micro (Ubuntu 24.04, 15 GB gp3 root + 5 GB gp3 pgdata)
```

All AWS resources are in `deploy/terraform/`. State is local (`terraform.tfstate` — gitignored). To change infra: edit `.tf` files, then `cd deploy/terraform && terraform apply`.

**Do not resize the instance via Terraform** — it would destroy and recreate it. Use the AWS console instead: stop → Actions → Change instance type → start.

Route 53 hosts `woodpeckerchess.com` (A record → EIP) and `www` (CNAME → apex).

### Scaling path

The t3.micro handles the current load comfortably. When it no longer does, signals and actions:

| Signal | Action |
| --- | --- |
| `CPUCreditBalance` CloudWatch alarm fires | Stop EC2 → AWS console: change type to t3.small → Start |
| Backend OOM / memory pressure | Same resize; t3.small = 2 GB RAM |
| P95 API latency > 2 s at low concurrency | Check Sentry traces for slow queries first; resize if DB-bound |

After resizing to t3.small, increase Gunicorn from 1 to 2 workers in the `prod` stage `CMD` of `backend/Dockerfile`. This doubles concurrent request capacity within the same instance.

**Do not resize via Terraform** — changing `instance_type` would destroy and recreate the instance, and `prevent_destroy = true` blocks this anyway. Use the AWS console instead: stop → Actions → Change instance type → start. In-place, no data risk, ~5 min downtime.

## Services

Four long-running Docker containers managed by Docker Compose at `/opt/woodpecker`, plus one ephemeral backup container launched by systemd:

| Container | Role |
| --------- | ---- |
| edge | nginx 1.31 with `deploy/nginx/https.conf` baked in · TLS termination, reverse proxy (ports 80 + 443) |
| frontend | nginx serving static React build |
| backend | Gunicorn · Flask · 1 worker · 4 threads · heartbeat files in `/dev/shm` |
| db | Postgres 16 · bind-mounted from `/mnt/woodpecker-data/pgdata` (dedicated EBS volume) |
| backup | Ephemeral — runs daily at 02:00 UTC via systemd, exits when done |

`/api/*` → backend:8000. Everything else → frontend:80. Postgres is internal only.

1 Gunicorn worker (not 2) to fit inside 1 GB RAM. 4 threads give concurrency without forking.

## How deploys work

Each image is built once, on the push to `main`, and a release promotes those exact images. The deploy migrates first, switches behind a health gate, smoke-tests the site and rolls back on its own when either fails.

1. **PR.** CI runs lint, tests and the image jobs. The "Build backend image" job rehearses the deploy below against a local compose stack (see [Deploy rehearsal in CI](#deploy-rehearsal-in-ci)).
2. **Push to `main`.** The `images` workflow builds `backend`, `frontend`, `edge` and `backup` with a buildx layer cache (`type=gha`, one scope per image and ISO week, so `apt-get upgrade` and `apk upgrade` rerun at least weekly), scans each with Trivy exactly as the PR jobs do, and only then pushes the scanned image to GHCR as `sha-<full commit sha>`. Its job summary lists the digests.
3. **Release.** Publishing a GitHub Release runs `deploy.yml`, which builds nothing:
   - **Promote.** It looks up `woodpecker-<image>:sha-<release commit>` for all four images. If any is missing, the run fails before it connects to the host. Otherwise `docker buildx imagetools create --prefer-index=false` adds the release tag and `latest` to those same manifests, the run checks that the release tag resolves to the same digest, and the job summary shows the digests.
   - **Deploy.** It copies the compose files, `deploy.sh`, `smoke-test.sh` and the backup units to `/opt/woodpecker`, rewrites `.env` from the environment secrets (keeping the running `IMAGE_TAG=`), and runs `scripts/deploy.sh deploy <tag>` on the host with the promoted digests.
   - **Public smoke test.** The runner runs `smoke-test.sh` against `https://woodpeckerchess.com` from outside, and the job summary shows the result.

The host-side steps live in [`scripts/deploy.sh`](scripts/deploy.sh), so they can be run and tested outside GitHub Actions. `deploy.sh deploy <tag>`, run in `/opt/woodpecker`:

1. **Record** the running tag: `IMAGE_TAG=` in `.env`, or the running backend container's tag when `.env` has none.
2. **Pull** the new images, and check each against `EXPECTED_DIGESTS` when it is set. A mismatch stops here.
3. **Migrate** with a one-off container of the *new* backend image, `docker compose run --rm --no-deps backend alembic upgrade head`, while the previous release keeps serving. If the migration fails, the script stops (exit 1) and the running containers are untouched.
4. **Switch** with `docker compose up -d --wait --wait-timeout 180 --no-build --remove-orphans`. The backend's health check requests `/health`, and `nginx` waits for `condition: service_healthy` on it. nginx is then restarted, because it resolves `backend` and `frontend` only at start-up, and waited on again until its own health check passes.
5. **Smoke-test** `/`, `/app` and `/api/auth/ping` with [`scripts/smoke-test.sh`](scripts/smoke-test.sh): 12 tries 5 s apart per path. On the host it resolves `woodpeckerchess.com` to `127.0.0.1`, so it checks the edge, the certificate and both upstreams without depending on DNS. The public check from the runner comes after.
6. **On failure of 4 or 5**, it brings the stack back up on the recorded tag behind the same gate, smoke-tests it, records it in `.env` and exits 2 with `rolled back to <tag>`, which the workflow shows as an error. Migrations are not downgraded. Exit 3 means the rollback failed too and needs a person.
7. **On success**, it records `IMAGE_TAG=<tag>` in `.env`, logs each image's digest, and removes every `ghcr.io/<owner>/woodpecker-*` image whose tag is neither the new nor the previous one, then dangling images. The previous release stays on disk for the next rollback.

Each phase logs a `[deploy] phase=…` line. Exit codes: 0 deployed, 1 failed before the switch with nothing changed, 2 rolled back, 3 rollback failed. The script reads `COMPOSE_FILE`, `SITE_URL`, `SMOKE_CURL_ARGS`, `WAIT_TIMEOUT`, `ENV_FILE`, `PULL` and `EXPECTED_DIGESTS`; `deploy.sh` with no arguments prints them.

Because the migration runs before the switch and stays applied after an automatic rollback, every migration must work with the previous release's code. See the expand/contract rule under "Making a schema migration" in the root `AGENTS.md`.

### Health checks

| Service | Check | Defined in |
| --- | --- | --- |
| backend | Python `urllib` GET `http://127.0.0.1:8000/health`, as the image user `10001:10001`; every 10 s, 5 s timeout, 3 retries, 60 s start period (probed every 2 s) | `backend/Dockerfile` `HEALTHCHECK`, repeated in `docker-compose-prod.yml` |
| edge | `curl -fsk https://127.0.0.1/healthz` (a `return 200` location in `https.conf`), which needs the certificate to load | `deploy/nginx/Dockerfile` `HEALTHCHECK` |
| db | `pg_isready` | `docker-compose.yml` |

The prod compose file repeats the backend check because it is also the rollback gate for releases built before #545, whose images have no `HEALTHCHECK`. Every released backend image has `/health` (since the first tag) and Python, so the same check works for all of them. The edge check stays in the image only, since older edge images have no `/healthz`; an older edge image is gated on running instead.

`docker inspect --format '{{json .State.Health}}' woodpecker-backend-1` on the host shows the status and the last checks.

### Deploy rehearsal in CI

The "Build backend image" job in `ci.yml` builds the backend, frontend and edge images locally as `ghcr.io/ci/woodpecker-<image>:good` and runs [`scripts/rehearse-deploy.sh`](scripts/rehearse-deploy.sh), which drives `deploy.sh` with `PULL=0` against the prod compose files plus `docker-compose-ci.yml` and a self-signed certificate:

| Step | Image | Expected |
| --- | --- | --- |
| First deploy | `good` | exit 0; backend and edge `healthy`, the backend as `10001:10001`; smoke test passes; then `smoke_test_prod.py` checks PID 1 is gunicorn with `--worker-tmp-dir /dev/shm` |
| Failing migration | `broken-migration`, `good` plus a migration that raises (`deploy/rehearsal/broken-migration`) | exit 1; the same backend container keeps serving `good` |
| Failing health gate | `broken-health`, `good` with a server whose `/health` returns 500 (`deploy/rehearsal/broken-health`) | exit 2 naming `good`; `good` serving and healthy again |
| Second deploy and prune | `good-again` | exit 0; only the `good` and `good-again` tags remain |

To rehearse locally, export the job's `env:` block, build the backend as `ghcr.io/ci/woodpecker-backend:good`, set `RUNNER_TEMP`, and run the same subcommands in order. Ports 80 and 443 must be free, and `certs` writes to `/etc/letsencrypt` with `sudo`.

## Releasing

1. Go to **GitHub → Releases → Draft a new release**.
2. Click **"Choose a tag"** and type a new semver tag (e.g. `v1.2.3`), targeting `main`.
3. Click **"Generate release notes"** — PRs are automatically categorised by label.
4. Review the notes and click **Publish release**.

The release must target a commit on `main` whose `images` workflow run passed, because the release only promotes the images that run pushed. Wait for it to finish after a merge. A release for any other commit fails in the promote job, before it touches the host.

**Tag format:** `vMAJOR.MINOR.PATCH` — follow [semver](https://semver.org). Increment PATCH for fixes, MINOR for new features, MAJOR for breaking changes.

The edge nginx config is **baked into the `edge` image** (`deploy/nginx/Dockerfile` copies `deploy/nginx/https.conf`). Nothing nginx-related lives on the host apart from the certificates and the certbot webroot (`/var/www/certbot`). CI builds the image and runs `nginx -t` against it on every PR, so a broken config fails the PR, not the deploy. A rollback (see [Rollback](#rollback)) restores the edge config together with the app.

## GitHub secrets

| Secret | Value |
| ------ | ----- |
| `EC2_HOST` | Elastic IP from AWS console (or `terraform output -raw eip_public_ip`) |
| `EC2_SSH_KEY` | Private key for `woodpecker-key` |
| `GHCR_TOKEN` | GitHub PAT with `write:packages` |
| `BACKUP_BUCKET` | Output of `cd deploy/terraform && terraform output -raw backup_bucket_name` |

Application secrets live in `/opt/woodpecker/.env` on the server only.

## TLS

Cert from Let's Encrypt, stored at `/etc/letsencrypt/live/woodpeckerchess.com/` and mounted read-only into the nginx container. The first certificate on a fresh instance is issued with `certbot --standalone` (nginx is not running yet); `instance-bootstrap` then switches renewal to `webroot` (`/var/www/certbot`) so renewals work while nginx holds port 80. Renewed automatically by `certbot.timer` (systemd, twice daily) from 30 days before expiry. A deploy hook at `/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh` restarts the nginx container after renewal.

The port-80 server block must keep the HTTPS redirect inside `location /`. A server-level `return` runs before location matching and would redirect `/.well-known/acme-challenge/` too, breaking renewal (this caused the 2026-10-07 expiry).

Let's Encrypt no longer emails expiry reminders, and the Route 53 health check does not validate certificates, so a failing renewal is otherwise silent. The `tls-cert-check` workflow fails on every PR to `main` when the live certificate has fewer than 20 days left, which means renewal has been failing for at least 10 days. Check renewal health on the server with:

```bash
ssh ubuntu@$EC2_HOST "sudo certbot certificates && sudo certbot renew --dry-run --no-random-sleep-on-renew"
```

Certificates stay on the host and are mounted read-only into the edge container. To change the nginx config, edit `deploy/nginx/https.conf` and publish a release.

## Backups

A systemd timer (`woodpecker-backup.timer`) fires daily at 02:00 UTC. It runs `docker compose run --rm backup` as the `ubuntu` user, which starts the `woodpecker-backup` container. The container connects to `db:5432` over the Docker network, streams `pg_dump` through gzip, uploads to S3 under `YYYY/MM/woodpecker_TIMESTAMP.sql.gz`, and re-downloads the file to verify gzip integrity. Backups are kept for 30 days via an S3 lifecycle rule.

The EC2 instance has an IAM instance profile that grants write access to the backup bucket — no credentials in `.env` are needed.

The backup container reports check-ins to Sentry Cron Monitors (`woodpecker-backup` monitor in the `woodpecker-backend` project). A missed or failed check-in triggers a Sentry alert. The monitor is created automatically on first successful run.

### Backup image

`deploy/backup/` is its own uv project. Runtime dependencies (`boto3`, `sentry-sdk`) are in `pyproject.toml` under `[project]`, the dev group holds `boto3-stubs[s3]`, mypy and ruff, and exact versions live in `uv.lock`. Dependabot updates both files together.

The Dockerfile follows the backend's pattern: a builder stage syncs the runtime dependencies into `/opt/venv` with a pinned uv, and the runtime stage is a fresh `python:3.15-slim` with `postgresql-client`, the venv and `backup.py`. pip, uv and the stubs never reach the image, and the container runs as the non-root `app` user (UID and GID `10001`). The systemd unit passes no `--user` and mounts nothing, so it needs no change for the non-root user: `pg_dump` output goes to a temp file in `/tmp`.

Lint locally from `deploy/backup/`:

```bash
uv sync --locked
.venv/bin/ruff check .
.venv/bin/mypy backup.py
```

CI runs the same lint in the "Build backup image" job, then checks that the image runs as UID `10001`, has `pg_dump` and no pip or uv, and installs exactly the packages `uv export --locked --no-dev` lists.

### Files on the server

| Path | Purpose |
| ---- | ------- |
| `/etc/systemd/system/woodpecker-backup.service` | oneshot service unit |
| `/etc/systemd/system/woodpecker-backup.timer` | daily timer unit |

### Checking backup status

```bash
ssh ubuntu@$EC2_HOST

# Is the timer active and when does it next fire?
systemctl list-timers woodpecker-backup.timer

# Logs from the last run
journalctl -u woodpecker-backup.service -n 50

# List files in S3
source /opt/woodpecker/.env
aws s3 ls s3://${BACKUP_BUCKET}/ --recursive
```

### Running a backup manually

```bash
ssh ubuntu@$EC2_HOST
sudo systemctl start woodpecker-backup.service
journalctl -u woodpecker-backup.service -f
```

### Validating a backup locally

Run this from your local machine (requires AWS CLI access to the backup bucket and Docker).

Add `BACKUP_BUCKET` and `AWS_REGION` to `~/.woodpecker-prod-env` if not already present:

```bash
echo 'BACKUP_BUCKET=your-bucket-name' >> ~/.woodpecker-prod-env
echo 'AWS_REGION=eu-west-1' >> ~/.woodpecker-prod-env
```

Then validate the latest backup:

```bash
make -C deploy db-backup-validate-latest
```

Or validate a specific backup key:

```bash
make -C deploy db-backup-validate S3_KEY=YYYY/MM/woodpecker_TIMESTAMP.sql.gz
```

The script will download the backup, verify the gzip is readable, and restore it into an isolated `postgres:16` container on `localhost:5434`. It prints connection instructions on success. The container persists after validation so you can inspect the data manually. To clean up:

```bash
make -C deploy db-backup-validate-clean
```

This does **not** touch the production database or your normal local dev database.

### Restoring from backup (production disaster recovery)

```bash
ssh ubuntu@$EC2_HOST

# Find the backup to restore
source /opt/woodpecker/.env
aws s3 ls s3://${BACKUP_BUCKET}/ --recursive

# Download and restore (stop backend first for a clean restore)
cd /opt/woodpecker
docker compose -f docker-compose.yml -f docker-compose-prod.yml stop backend
aws s3 cp s3://${BACKUP_BUCKET}/YYYY/MM/woodpecker_TIMESTAMP.sql.gz /tmp/restore.sql.gz
gunzip -c /tmp/restore.sql.gz | docker compose \
  -f docker-compose.yml -f docker-compose-prod.yml \
  exec -T db psql -U woodpecker woodpecker
docker compose -f docker-compose.yml -f docker-compose-prod.yml start backend
rm /tmp/restore.sql.gz
```

## pgdata EBS volume

Postgres data lives on a **dedicated 5 GB gp3 EBS volume** (`woodpecker-pgdata`) mounted at `/mnt/woodpecker-data` on the host. The DB container uses it via a bind mount (`/mnt/woodpecker-data/pgdata:/var/lib/postgresql/data`). This volume is managed separately from the EC2 root volume — it has `prevent_destroy = true` in Terraform and `delete_on_termination = false` on the root volume — so accidental instance termination cannot destroy the database.

### Fresh instance setup (disaster recovery)

After `terraform apply` creates a new instance and attaches the pgdata EBS volume, a single command handles the rest:

```bash
make -C deploy instance-bootstrap
```

Requires `DOMAIN_NAME` and `CERTBOT_EMAIL` in `~/.woodpecker-prod-env`. Once it completes, publish a GitHub release to deploy the application.

The bootstrap script is the authoritative record of every configuration decision applied to the instance. It is idempotent and can be safely re-run. It covers:

| Step | What it does |
| ---- | ------------ |
| Mount pgdata EBS | Binds `/dev/nvme1n1` → `/mnt/woodpecker-data` with `nofail` |
| Swap (2 GB) | Safety buffer so memory spikes degrade gracefully instead of OOM-killing Postgres |
| Docker log rotation | Caps container logs at 10 MB × 3 per container — prevents root volume fill |
| DHCP keep-alive | `KeepConfiguration=dhcp` drop-in: retains IP if DHCP renewal times out rather than tearing down the interface |
| Disable fwupd | Firmware updates inside a VM are meaningless; the service downloads ~2 MB every hour and processes it for ~20 minutes — enough to cause DHCP renewal collisions |
| Mask fwupd daemon | Timer disabled above; daemon masked so it cannot be restarted by any other trigger (~14 MB freed) |
| Disable motd-news / update-notifier | Desktop notification tools with no server value |
| needrestart list-only | Prevents `unattended-upgrades` from auto-restarting Docker after package installs |
| Mask multipathd | Manages redundant SAN/NAS paths — meaningless on EC2 EBS single-path volumes (~26 MB freed) |
| Remove amazon-ssm-agent snap | IAM role lacks SSM permissions; agent is inactive and provides no value. SSH key access is the only access method (~14 MB freed) |
| AWS CLI | Installed if missing — used for operator backup listing and restore commands on the host |
| TLS certificate | `certbot --standalone` for apex and `www`, then renewal switched to `webroot` and the nginx reload deploy hook installed |

## Monitoring

### Sentry (application layer)

Errors and performance traces are sent to [woodpecker-n0.sentry.io](https://woodpecker-n0.sentry.io).

- **Backend**: `FlaskIntegration` (request/response lifecycle) + `SqlalchemyIntegration` (every DB query within a sampled request). `traces_sample_rate=0.1` (10%).
- **Frontend**: `browserTracingIntegration` captures page load timing, route navigations, and web vitals (LCP, FCP, TTFB). `tracesSampleRate=0.1` (10%).

**What to look at in Sentry → Performance:**

- P75/P95 per endpoint — `dashboard.get_dashboard` and `leaderboard.get_leaderboard` are the most complex and will surface first under load
- DB query spans — each backend trace shows individual SQL statements with timing
- Web vitals — frontend traces show LCP/FCP/TTFB per page navigation

**Quota**: The Developer plan includes 5 M spans per billing period (resets 5th of each month). Current usage is well under 1%. Check `woodpecker-n0.sentry.io/settings/billing/` to monitor. If usage approaches the limit, lower `traces_sample_rate` to 0.05 on both backend and frontend before considering an upgrade.

### CloudWatch (infrastructure layer)

Four alarms are managed by Terraform (`deploy/terraform/main.tf`):

| Alarm | Metric | Threshold | What it means |
| ----- | ------ | --------- | ------------- |
| `site-down` | Route 53 `HealthCheckStatus` | < 1 for 1 min | HTTPS probe failed 3× in a row — site is unreachable from outside. Detection time ~90 s. |
| `instance-status-failed` | `StatusCheckFailed_Instance` | > 0 for 2 min | OS or network not responding (e.g. DHCP loss, kernel hang). Stop/start the instance. |
| `system-status-failed` | `StatusCheckFailed_System` | > 0 for 2 min | AWS hardware issue. Open an AWS support case. |
| `cpu-credit-low` | `CPUCreditBalance` | < 20 for 10 min | t3.micro burst credits nearly exhausted — CPU will throttle to 10%. Resize to t3.small. |

The `site-down` alarm uses a Route 53 health check whose CloudWatch metrics only appear in `us-east-1`. Terraform creates a second SNS topic there for this alarm — both require email confirmation.

To enable all alarms:

1. Set `alert_email` and `domain_name` in `deploy/terraform/terraform.tfvars`
2. Run `cd deploy/terraform && terraform apply`
3. Confirm **both** subscription emails AWS sends — one from `eu-west-1`, one from `us-east-1`

To check credit status manually: AWS Console → EC2 → select instance → Monitoring tab → **CPUCreditBalance**.

### Disk

After a successful deploy or rollback, `deploy.sh` removes every `woodpecker-*` image whose tag is neither the current nor the previous one, then dangling images. The previous release stays on disk so a rollback needs no pull, and the 15 GB root volume holds two releases.

To check disk usage at any time:

```bash
ssh ubuntu@$EC2_HOST "df -h && docker system df"
```

## Database access

Operator credentials live in `~/.woodpecker-prod-env` outside the repo (chmod 600, never committed). Create it manually:

```bash
cat > ~/.woodpecker-prod-env << 'EOF'
EC2_HOST=your-ec2-host
PROD_DB_PASSWORD=your-db-password
BACKUP_BUCKET=your-backup-bucket-name
AWS_REGION=eu-west-1
DOMAIN_NAME=woodpeckerchess.com
CERTBOT_EMAIL=your-email@example.com
EOF
chmod 600 ~/.woodpecker-prod-env
```

```bash
# Open a background tunnel (localhost:5433 → production DB)
make -C deploy db-tunnel-start

# Interactive psql
make -C deploy db-shell

# Single query (useful for scripting and LLM-driven inspection)
make -C deploy db-query SQL="SELECT count(*) FROM training_items"

# Close the tunnel and unexpose the DB port on EC2
make -C deploy db-tunnel-stop

# Direct psql shell on EC2 without a local tunnel
make -C deploy db-shell-ec2
```

GUI tools (Beekeeper, TablePlus, etc.): run `db-tunnel-start`, connect to `localhost:5433` with user `woodpecker` and the password from `~/.woodpecker-prod-env`.

## Rollback

A deploy that fails its health gate or smoke test rolls itself back (see [How deploys work](#how-deploys-work)). To return to an older release by hand, run the **rollback** workflow: GitHub → Actions → rollback → Run workflow, with the release `tag` to return to.

1. **Validate:** the tag must be `vMAJOR.MINOR.PATCH` and all four images (`backend`, `frontend`, `edge`, `backup`) must exist in GHCR for it. Releases before the edge image (#423) are refused before anything touches the host.
2. **Optionally downgrade migrations** (`downgrade_migrations`, off by default). The target release's migration head is read from its backend image (`alembic heads`, or `flask db heads` for images before #551), the run aborts unless there is exactly one, and the downgrade runs on the *currently running* backend, because only the newer code has the migration files needed to step down. Leave it off unless the newer release's migrations are incompatible with the older code. The "Database migrations" PR check proves that every revision added since it was introduced (#546) downgrades. Older revisions were never checked, and `e2f3a4b5c6d7` is known not to downgrade (`relation "subset_puzzles" does not exist`), so no rollback can step below it.
3. **Switch:** `scripts/deploy.sh rollback <tag>`, the same script as a deploy without the migration step: pull, `up --wait` behind the health gate, smoke test, record `IMAGE_TAG=<tag>` in `.env`, prune. If the target fails the gate, the script restores the release that was running and exits 2. After a migration downgrade that restored release runs against the downgraded schema, so check it by hand. Migrations are never upgraded during a rollback.
4. **Public smoke test** of `/`, `/app` and `/api/auth/ping` from the runner.

A backend image from before #543 has its own gunicorn command baked in (`--workers 2`, without `--worker-tmp-dir`), and the prod compose file no longer overrides it, so a rollback to one runs two workers until the next deploy.

`IMAGE_TAG` in `.env` is the version the host runs. Deploys write it and rollbacks change it, so later compose commands (the nightly backup, `db-tunnel-start`) use the same version instead of `latest`. Deploys and rollbacks share a concurrency group, so they never run at the same time. To roll forward again, publish a new release or run the workflow with the newer tag.

Version tags are in the GHCR package history and the GitHub Releases page.
