# Deploying SEKO

One Linux server runs everything with Docker Compose:

| Container | What it does | Reachable from |
|---|---|---|
| `web` | Caddy: serves the PWA, proxies `/api` to the API, gets and renews the HTTPS certificate | the internet (80, 443) |
| `api` | NestJS server | `web` only |
| `mongo` | MongoDB 8, password-protected | `api` only |
| `redis` | Redis 7 with append-only persistence (sessions, OTPs, rate limits) | `api` only |

Data lives in Docker volumes: `mongo-data`, `redis-data`, `uploads` (user files) and `caddy-data` (certificates).

Files: `Dockerfile` (targets `api` and `web`), `deploy/docker-compose.prod.yml`, `deploy/Caddyfile`, `deploy/.env.prod.example`, and the scripts `deploy/deploy.sh`, `smoke.sh`, `backup.sh` and `restore.sh`.

## What you need

- **A server.** Ubuntu 24.04 or Debian 12, with at least 2 vCPU, 4 GB RAM and 40 GB disk. Install Docker Engine with the Compose plugin. A server in Iran keeps Zibal and Kavenegar calls domestic.
- **A domain.** Point its A record at the server, and open ports 80 and 443. Port 80 is needed for the Let's Encrypt challenge and the http→https redirect.
- **Zibal.** A live merchant ID. Register the domain in the Zibal panel; the callback is `https://<domain>/api/v1/payments/zibal/callback`.
- **Kavenegar.** An API key and a **verify/lookup template** whose `%token%` is the 6-digit code. It is named `seko-otp` by default. Optionally, a dedicated sender line for reminder messages.

### Servers in Iran

Docker Hub refuses Iranian IP addresses. Set the mirror lines in `deploy/.env.prod`; they are listed, commented out, at the end of `.env.prod.example`. ArvanCloud's mirror `docker.arvancloud.ir` was verified for the node and caddy images. If npm is slow or blocked, set `NPM_REGISTRY` as well.

## First deploy

```bash
git clone <repo> /opt/seko && cd /opt/seko
cp deploy/.env.prod.example deploy/.env.prod && chmod 600 deploy/.env.prod
# Fill every value in deploy/.env.prod. Generate secrets with:  openssl rand -hex 32
# A value containing $ must be wrapped in single quotes, or docker compose expands it.
deploy/deploy.sh
```

`deploy.sh` takes the following steps:

1. Builds images tagged with the current git commit.
2. Starts the stack.
3. Waits for the API's health check.
4. Runs `smoke.sh` against `WEB_ORIGIN`.

### Settings the API checks at startup

With `NODE_ENV=production` the API refuses to start unless all of the following hold:

- `PAYMENT_DRIVER` is `zibal` and `ZIBAL_MERCHANT` is not `zibal`. The value `zibal` is the sandbox merchant, whose verify call reports success without real money.
- `SMS_DRIVER` is `kavenegar`, with its API key and template set.
- `WEB_ORIGIN` is a public `https://` origin.
- The two JWT secrets are not the example values, and they differ from each other.
- `SUPER_ADMIN_PASSWORD` has at least 12 characters and is not the seed password.

If the API keeps restarting, run `docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod logs api`. The log line `Invalid environment: {...}` names the key that failed.

The super admin account is created on the **first** boot only. Changing `SUPER_ADMIN_PASSWORD` later has no effect; change the password in the app instead.

### Before you announce the site, check the real integrations by hand

The automated tests never called the real Zibal or Kavenegar.

1. **SMS.** Sign up with your own mobile number and confirm the code arrives through the Kavenegar template.
2. **Payments.**
   1. Top up the wallet with a small amount, such as 10,000 Toman, and pay it on Zibal.
   2. Confirm that the balance increases and that the payment shows in the admin panel with its reference number.
   3. Start a second payment and cancel it on the gateway page. It must end up failed, with no change to the balance.
3. **Logs.** Check the API log for errors from `Kavenegar` or `Zibal`.

## Releasing an update

```bash
cd /opt/seko && git pull && deploy/deploy.sh
```

- **Downtime.** Restarting the API container takes a few seconds. Payments that are in flight during the restart are not lost: the expiry job re-verifies with Zibal before it expires a payment.
- **Release list.** `deploy/deploy.sh --list` lists the releases deployed on this server.

## Rolling back

```bash
deploy/deploy.sh <previous-tag>      # e.g. deploy/deploy.sh 79bf032 — no rebuild, starts the old images
```

- **What a rollback restores.** Images from earlier releases stay on the server until you prune them. A rollback changes code only: database contents stay as they are.
- **Cleanup.** To free disk space, prune old images now and then, but keep the last few release tags: `docker image ls 'seko-*'`.

## Backups

`deploy/backup.sh` writes `deploy/backups/<timestamp>/`. That folder contains `mongo.archive.gz`, a `mongodump` of the `seko` database, and `uploads.tar.gz`. The script keeps 14 days of backups; set `KEEP_DAYS` to change that.

```cron
15 3 * * * /opt/seko/deploy/backup.sh >> /opt/seko/deploy/backup.log 2>&1
```

Backup files are readable by their owner only. **Copy the backups off the server** to another host or to object storage, and encrypt them on the way (for example with `age` or `gpg`): they contain every user's personal data. A backup on the same disk does not survive the loss of that disk.

To restore, run the script below. It asks for confirmation, stops the site, replaces the database and the uploaded files, signs everyone out (clears Redis) and starts the site again:

```bash
deploy/restore.sh deploy/backups/<timestamp>
```

Redis is not backed up. Losing it signs users out and clears pending OTP codes and rate limits; no business data is lost.

## Day to day

```bash
cd /opt/seko/deploy
C="docker compose -f docker-compose.prod.yml --env-file .env.prod"
$C ps                       # status and health
$C logs -f --tail=200 api   # API logs (rotated: 5 × 20 MB per container)
./smoke.sh https://<domain> # read-only checks
```

- **HTTPS.** Caddy renews certificates by itself. Renewal needs port 80 reachable from the internet. During an international-internet outage, renewal is retried until it succeeds, and certificates are renewed 30 days before they expire.
- **Database access.** MongoDB and Redis expose no ports. To inspect the data, run `$C exec mongo mongosh -u "$MONGO_USER" -p` on the server.
- **Demo data.** The seed script refuses to run against a production configuration. Demo data is for development only.
