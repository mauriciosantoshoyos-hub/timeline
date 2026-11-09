# Timeline single-VM runtime

These tools install and operate the Timeline OCI image on one Debian/Ubuntu GCE VM. They do not create cloud resources, credentials, or secrets. Run all commands below as root (or with `sudo`); use a dedicated VM and a dedicated GCS backup bucket.

## Host and cloud prerequisites

Use a supported Debian/Ubuntu image with systemd and rootful Podman (Podman 4.3+), nginx, curl, tar, flock, git, and Google Cloud CLI (`gcloud`). Install and update these packages using your distribution's official repositories and Google's official Cloud CLI instructions. The VM must have a static external IPv4 address reserved and attached, and a firewall rule allowing inbound TCP 80/443. Do not open port 3000. Assign the VM service account only the permissions needed to write backup objects; grant a restore operator object-read access when needed. Use ADC from the VM service account; do not create or copy service-account key files.

Create the GCS bucket separately. Give the VM service account `roles/storage.objectCreator` on that bucket (and `roles/storage.objectViewer` only if the VM must restore). Configure a bucket lifecycle rule to expire objects under the backup prefix after 30 days or your chosen retention. The scripts only upload unique, timestamped objects; they never delete remote objects or change bucket lifecycle. Daily backups mean up to one day of changes may be lost.

The application image is expected to run as UID 1000, listen on container port 3000, and use `/app/data` for SQLite and uploads. Authentication is provided by the app. The required `/etc/timeline/app.env` must set at least `AUTH_MODE=required`, `AUTH_PASSWORD_HASH`, `AUTH_SESSION_SECRET` (32+ random bytes), `AUTH_COOKIE_SECURE=true`, `ORIGIN=https://<STATIC_IPV4>`, `ADDRESS_HEADER=x-real-ip`, and the app's SQLite/uploads/backup paths under `/app/data`. Use the app's password-hash helper interactively; never put a plaintext password in arguments, shell history, or this file. Keep this file root-owned, mode 0600. This is a Podman environment file, not a shell script: do not quote or escape the generated hash. Only trust `x-real-ip` because the loopback-only proxy overwrites it; do not expose the application port directly.

Authentication configuration is read when the process starts serving requests. Restart the app after changing credentials. Sessions expire after 24 hours; replacing the password hash or signing secret invalidates old sessions. Login attempts are throttled in memory per process. Both pages and APIs/uploads require the session cookie, and mutating requests require a matching `Origin` header. A successful update's `/login` readiness check also confirms that authentication configuration was accepted.

## Configure and install

1. Reserve and attach the GCE static IPv4; create the firewall rule and bucket and assign VM IAM before continuing.
2. Create the root-only config directory and `/etc/timeline/deploy.env` (`root:root`, mode 0600), as shell-style assignments, for example:

   ```sh
   sudo install -d -o root -g root -m 0750 /etc/timeline
   sudoedit /etc/timeline/deploy.env
   sudo chown root:root /etc/timeline/deploy.env
   sudo chmod 0600 /etc/timeline/deploy.env
   ```

   Set these values (sample only):

   ```sh
   TIMELINE_PUBLIC_IP=203.0.113.10
   TIMELINE_ACME_EMAIL=ops@example.com
   BACKUP_BUCKET=gs://your-dedicated-bucket/timeline
   IMAGE_REPOSITORY=localhost/timeline
   ```

   Use your real static IP, email, and bucket; do not copy the sample values. The Certbot image is pinned in the scripts to `docker.io/certbot/certbot:v5.4.0`.
3. Create `/etc/timeline/app.env` with the application settings and generated hash/session secret described above, root:root mode 0600. Use `sudoedit`, then `sudo chown root:root /etc/timeline/app.env && sudo chmod 0600 /etc/timeline/app.env`. Setup refuses to run if either file is absent or has a different mode.
4. Clone the trusted project checkout and run `sudo deploy/install` from it. This installs the service scripts and units, prepares data and ACME webroot directories, and enables and starts the persistent daily backup and hourly certificate-renewal timers without requiring a reboot. It does not start the app; first certificate issuance and image deployment follow below. Initial nginx configuration serves ACME challenges over HTTP without enabling an invalid/missing certificate.
5. Issue the first IP certificate: `sudo /usr/local/libexec/timeline/tls-issue`. This uses the pinned Certbot OCI image `docker.io/certbot/certbot:v5.4.0`, webroot validation, and Let's Encrypt's `shortlived` profile. IP address certs require Certbot 5.4+ webroot support and have a short lifetime (about 160 hours); the hourly timer renews them. After issuance, nginx switches to HTTPS and reloads only after config validation. Ensure inbound port 80 remains reachable for renewals.
6. Build and deploy the first image using the manual-update command below. Confirm `systemctl status timeline nginx` and open `https://<STATIC_IPV4>/login`.

The nginx proxy overrides `X-Real-IP`/`X-Forwarded-For` with the peer address, forwards HTTPS protocol, limits request bodies to 32 MiB (16 KiB for both `/login` and `/login/`), and proxies only to host loopback `127.0.0.1:3000`. Oversized login bodies are rejected at the proxy before reaching the app. The container itself publishes only to that loopback address. The `pnpm start` server.js path and container default also limit total request bodies to 32 MiB (`BODY_SIZE_LIMIT=32M`); keep the general Node and nginx limits matched if you raise them, and leave the separate login limit in place.

Individual uploaded files remain limited to 25 MiB. Upload and ZIP-import requests use raw file/archive bytes, and the total request limit includes archive metadata overhead. The entire compressed ZIP must fit within 32 MiB. An export with many files may exceed that size; raise both `BODY_SIZE_LIMIT` in `/etc/timeline/app.env` and nginx's `client_max_body_size` to the same bounded value if you need to import larger archives. Do not disable either limit.

## Updates

Manual update from a trusted, clean checkout (the command does not reset or alter your checkout):

```sh
cd /path/to/trusted/timeline-checkout
sha=$(git rev-parse HEAD)
test -z "$(git status --porcelain)"
sudo podman build -t "localhost/timeline:$sha" .
sudo /usr/local/libexec/timeline/update "localhost/timeline:$sha"
```

`update IMAGE` accepts one validated image reference, pulls it, resolves it to a Podman immutable image ID, records that ID for systemd, restarts the service, and checks `http://127.0.0.1:3000/login`. On failed readiness it restores the prior image ID and restarts the prior service. It uses a shared `flock` lock with backup/restore and never prunes old images automatically. Check `journalctl -u timeline` after failure.

For automatic Git-triggered builds on the VM, use the trusted bare repository and exact commit object (no checkout/reset of a working tree):

```sh
sudo /usr/local/libexec/timeline/git-update /srv/git/timeline.git FULL_40_OR_64_HEX_COMMIT
```

This verifies the exact full commit hash, creates a detached temporary Git worktree, builds `localhost/timeline:<commit>`, then calls the same `update` path as manual deployment. An operator-managed `post-receive` hook may run it for an approved branch; for example, after configuring branch protections and making the hook executable:

This example deploys this repository's `master` branch. Adjust the branch filter before installing the hook if you deploy a different branch.

```sh
#!/bin/sh
set -eu
while read old new ref; do
  [ "$ref" = refs/heads/master ] || continue
  exec /usr/local/libexec/timeline/git-update /srv/git/timeline.git "$new"
done
```

Only allow trusted commits to trigger production builds. The hook and Git remote are operator-managed; setup does not change remotes or install hooks.

## Backups and restore

The persistent systemd timer runs daily around 03:17 UTC with up to 15 minutes randomized delay and catches up after downtime. To run manually: `sudo /usr/local/libexec/timeline/backup`. The script takes the shared lock, gracefully stops Timeline, archives the entire data directory (including SQLite WAL/SHM and uploads) while stopped, restarts the app, then uploads a unique `timeline-<UTC timestamp>.tar.gz` object with `gcloud storage cp`. A trap restarts the app if archiving or upload fails. Backups never include `/etc/timeline/app.env` or TLS private keys.

Restore from a local archive or `gs://...` object:

```sh
sudo /usr/local/libexec/timeline/restore gs://your-dedicated-bucket/timeline/timeline-YYYYMMDDTHHMMSSZ.tar.gz
# or: sudo /usr/local/libexec/timeline/restore /path/to/timeline-....tar.gz
```

Restore validates gzip tar members and rejects absolute paths, traversal, links, and special files before extraction; it stages extraction first, takes the same lock, preserves existing data under `/var/lib/timeline/pre-restore-<UTC timestamp>`, then replaces the data directory and starts the service if it was running. Keep the preserved copy until the restored app is verified. Do not manually extract untrusted archives into the data directory.

Useful operations:

```sh
systemctl list-timers 'timeline*'
systemctl status timeline.service timeline-backup.timer timeline-tls-renew.timer
journalctl -u timeline-backup.service -u timeline-tls-renew.service
```

## Scope and validation

This tooling does not provision GCE, reserve IPs, create buckets, configure IAM/firewall rules, add a Git remote, or run cloud operations during setup. It assumes rootful Podman and Debian/Ubuntu nginx site directories. It supports IPv4 static addresses only. Locally test orchestration with `python3 -m unittest discover -s tests/deploy -v`; a local pass does not verify real Podman/systemd/GCE/GCS/Let's Encrypt operation. Validate those integrations on a disposable VM before production.
