# Timeline

[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-support-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/mauriciosarr)

## Standalone Go/Svelte edition

Create zoomable timelines with dated events, parent relationships (up to three levels), notes, tags and colors. Search, duplicate, print, export JSON or restore an older revision. Dates use astronomical years: 0 means 1 BC, -1 means 2 BC. This edition has individual accounts, not the original shared password.

To copy an existing timeline, close the legacy app, checkpoint its database if necessary, then run `python3 standalone/export-legacy.py data/timeline.db private-export` from the repository root, choosing a **new** output directory. Import each resulting JSON file once through Import JSON. Keep these private files out of Git. Original row metadata is retained for reference, not updated with later edits. The port does not copy uploads or implement the legacy ZIP, PDF or scheduled-backup features.

From the repository root on Linux x86-64, with Go 1.25+, GCC, static libc, binutils, Node 22.17+ and npm for the build:

```sh
(cd standalone && ./ctl standalone)
./run-web create-admin admin you@example.com
./run-web serve
```

Run `create-admin` once. Open its private setup link after the server starts, then sign in at http://127.0.0.3:8083. Use that exact host to keep cookies separate. Without SMTP, invitation and reset links appear in server logs. Keep these logs private. For HTTPS configure SMTP and system CA certificates.

Only `standalone/bin/app` is needed for normal local operation. The launcher sets `APP_URL` and `LISTEN`; if running the binary directly, set those variables to match your address and set `DATA_DIR` to a writable private folder. Back up the data directory (default `standalone/data/`) with the app stopped. There is no live sync with the original app. Neither binaries nor runtime data belong in Git.

## Original application

A single-user app for building and browsing horizontal timelines from **20,000 BC to 3000 AD**. Add events with start and end dates, group them as sub-events, style and tag them, and export to PDF or a `.zip` archive. Run it locally or host it behind one shared password; there are no user accounts. Data stays in a SQLite file and an uploads directory.

- What the app does: [`spec.md`](./spec.md)
- How we write code: [`AGENTS.md`](./AGENTS.md)

---

## Getting Started

### Requirements
- Node.js 26+
- pnpm 10.34.9 (pinned in `package.json`)

### Install and run
```bash
pnpm install
cp .env.example .env
pnpm dev             # http://localhost:3000 (HOST and PORT in .env)
```

Database migrations (in `drizzle/`) run automatically when the server starts. Run the server from the project root, because it finds the `drizzle/` folder relative to the current directory.

For a production build:
```bash
pnpm build
pnpm start           # http://localhost:3000 (see "Network access" below)
```

Production requires a password by default. For a deliberately **local-only** production run, use `AUTH_MODE=disabled HOST=127.0.0.1 pnpm start`. To run it on a server, see the next section.

### Running on a server

Three settings are all you need: the **port**, a **password file**, and a **data folder**. The data folder holds everything the app stores: the database, uploaded files, archive backups, and the login signing key. Back up or move that one folder to keep or move your data.

First, put the password in a file that only you can read (one line, at least 12 characters):

```bash
install -m 600 /dev/null ~/timeline-password
nano ~/timeline-password          # or any editor
```

**With Podman or Docker** (any Linux distribution; build once from the project root):

```bash
podman build -t timeline .        # or: docker build -t timeline .
mkdir -p ~/timeline-data
podman run -d --name timeline -p 8080:3000 \
  -v ~/timeline-data:/data:Z \
  -v ~/timeline-password:/run/secrets/password:ro,Z \
  -e TIMELINE_PASSWORD_FILE=/run/secrets/password \
  timeline
```

Open `http://<server IP>:8080` and sign in. Change `8080` to choose the port, and `~/timeline-data` to choose where data is kept. The `:Z` suffixes are for SELinux systems (Fedora, RHEL); they are harmless elsewhere. The app runs as UID 1000 inside the container, so it needs write access to the data folder:

- **Rootless Podman:** add `--userns=keep-id:uid=1000,gid=1000` so your own user owns the files.
- **Docker or rootful Podman:** run `sudo chown 1000:1000 ~/timeline-data` once (not needed if your own UID is 1000).

**Without containers** (Node.js 26+ and pnpm installed):

```bash
pnpm install && pnpm build
DATA_DIR=~/timeline-data PORT=8080 HOST=0.0.0.0 \
  TIMELINE_PASSWORD_FILE=~/timeline-password pnpm start
```

To start it at boot, use [`deploy/timeline-simple.service`](./deploy/timeline-simple.service): copy it to `/etc/systemd/system/timeline.service`, edit the user, app folder, port and data folder, put the password in `/etc/timeline/password` (root-only, mode 600), then run `systemctl enable --now timeline`.

> **Plain HTTP:** the password and your data travel unencrypted, so anyone on the network path can read them. That is fine on a home or office network you trust. For the public internet, put an HTTPS reverse proxy (Caddy, nginx, Traefik) in front, set `ORIGIN=https://your.host`, and keep the app port closed to the outside. The hardened Google Compute Engine deployment below does this for you.

### Your first timeline

1. Choose **New timeline**, give it a name, and set its date range.
2. Double-click empty space in the timeline, or use the add-event button, to create an event.
3. Select an event to edit it in the right panel. Its start and end dates set where it sits (events can't be dragged), and the panel shows the calculated duration. Panel sections collapse, and the choice is remembered on this device.
4. Use **Create Sub-Event** in an event's panel, or set an event's **Parent Event**, to group events up to three levels deep. Sub-events are drawn just below their parent with a link icon. An event with sub-events can't be deleted until they are deleted or moved.
5. Databases and archives from earlier versions are upgraded automatically: durations become end dates, and each event's first event link becomes its Parent Event. Other links are dropped and listed — in the server log for a database, in a notice for an imported archive.
6. Scroll to zoom and drag empty space to pan. Search and tag filters apply to the selected timeline.
7. Export an archive to preserve its events and uploaded files; use PDF for a readable event list, with sub-events indented under their parent.

Dates can have year, month, or day precision. The interface uses BC/AD notation; a year-only start is positioned at the beginning of that year. End dates are inclusive: an event from 1914 to 1918 covers both whole years and lasts 5 years.

### Display settings
Use the two buttons at the top right:
- **Moon/sun:** switches between light and dark mode.
- **Display settings** (the **T** button): choose **System**, **Light** or **Dark**, and set the text size from 85% to 150%. Keyboard shortcuts: <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>+</kbd> / <kbd>−</kbd> / <kbd>0</kbd>.

Text size scales the whole interface, including the timeline drawing. Both settings are saved in the browser (`localStorage`), so each browser keeps its own. Press <kbd>/</kbd> to jump to search.

### Network access: localhost or 0.0.0.0
Development defaults to no login and listens only on `127.0.0.1`. Production defaults to requiring the shared-password login. Do not expose a development server to the internet.

Set the address and port in `.env`. Both `pnpm dev` and `pnpm start` read them:
```bash
HOST=127.0.0.1   # this machine only (default, recommended)
PORT=3000
```

| `HOST` | Who can connect |
|---|---|
| `127.0.0.1` | Only this machine: http://localhost:3000 |
| `0.0.0.0` | Every device on your network: http://<this machine's IP>:3000 |

Without `.env`, the defaults are `127.0.0.1`, with port 5173 for `pnpm dev` and 3000 for `pnpm start`.

To override `.env` for a single run:
```bash
PORT=8080 pnpm start
HOST=0.0.0.0 PORT=8080 pnpm start
pnpm dev --host 0.0.0.0 --port 8080
```
For `pnpm start`, settings come from shell variables, then `.env`, then defaults. Vite development/preview commands additionally accept CLI flags, which take priority. `pnpm start` does not parse host/port flags and stops with an error if `PORT` isn't a number from 1 to 65535. Both servers stop with an error if the port is already in use.

To find this machine's IP on Linux, run `ip -4 addr` or `hostname -I`. If another device can't connect, check that your firewall allows the port.

> **Warning:** with authentication disabled, anyone who can reach the app can read, change, and delete your timelines. For public access, use the hosted deployment with HTTPS and authentication; never expose the internal HTTP port directly.

### Shared-password authentication

Set the password with exactly one of these:

| Setting | Use |
|---|---|
| `TIMELINE_PASSWORD_FILE` | Path to a file containing the password (recommended: it stays out of process listings and shell history). |
| `TIMELINE_PASSWORD` | The password itself, for quick tests. |
| `AUTH_PASSWORD_HASH` | A pre-computed hash from `pnpm auth:password`, if you prefer not to store the password at all. |

Setting any of them turns the login on, even in development. Passwords must be one line of at least 12 characters. There are no default credentials.

The key that signs login sessions is created automatically on first start as `session-secret` in the data folder (readable only by the app's user), so sessions survive restarts. To manage it yourself instead, set `AUTH_SESSION_SECRET` to 32 or more random characters (for example from `openssl rand -hex 32`). When you write `AUTH_PASSWORD_HASH` in a shell, single-quote it so `$` is preserved; in a Podman `--env-file`, use it unquoted exactly as printed.

Sessions expire after 24 hours. Use **Sign out** in the toolbar to remove the browser's session cookie. Changing the password or the signing key invalidates existing sessions after restarting the app. Sessions use HttpOnly, SameSite=Lax cookies; authenticated responses are not cacheable. Login is limited to five attempts per client per minute, 60 attempts in total per minute, and two concurrent password checks per app process. Login bodies have a separate 16 KiB limit checked before form parsing, including for chunked requests.

The session cookie is marked `Secure` when the browser reached the app over HTTPS, and left unmarked over plain HTTP so login works on a direct `http://` port (`AUTH_COOKIE_SECURE=auto`, the default). Set `AUTH_COOKIE_SECURE=true` to always require HTTPS. Without `ORIGIN`, the app uses the protocol of the actual connection and ignores client-supplied forwarding headers. Behind an HTTPS proxy, set `ORIGIN` to the public `https://` address so cookies and origin checks match it. Production with a missing or invalid password configuration returns 503 and logs what to fix, without opening the database. Mutating requests must carry a matching `Origin` header, including authenticated API calls. All application data is shared by everyone with the password.

### Optional: hardened public deployment on Google Compute Engine

For a public server with HTTPS and off-site backups, see **[the deployment guide](./deploy/README.md)**. It targets a single Debian/Ubuntu VM with:

- Podman and systemd, using the root [`Containerfile`](./Containerfile).
- A static public IPv4 address, HTTPS, and automated certificate renewal; no domain required.
- Shared-password login and persistent host-mounted SQLite/uploads/local archives.
- Daily off-VM data snapshots to Google Cloud Storage, plus restore tooling.
- One update mechanism for manual deployment and a provider-independent Git trigger.

VM/bucket creation, IAM permissions, and firewall configuration are explicit operator steps. The tooling does not create cloud resources or embed cloud credentials. The app runs as a non-root container user; VM service administration requires root.

### Running in a Guix shell

The repo includes a [`manifest.scm`](./manifest.scm) with Node.js and the few system libraries the app needs. Guix doesn't package pnpm, so install it inside the shell with npm.

The quickest way is [`guix_shell_run.py`](./guix_shell_run.py), which enters the shell, installs pnpm and the dependencies on first use, builds, and starts the app:

```bash
./guix_shell_run.py                     # this machine only: http://127.0.0.1:3000, no password
./guix_shell_run.py --host 0.0.0.0 --port 8080 \
    --data-dir ~/timeline-data --password-file ~/timeline-password
./guix_shell_run.py --dev               # dev server with hot reload
```

Run `./guix_shell_run.py --help` for all options; `--dry-run` prints the `guix shell` command without running it. A data folder outside the project is shared into the container, and the password file is exposed read-only. The script refuses to listen on a network address without a password. To do the same steps by hand:

```bash
# From the project root:
guix shell --container --network --emulate-fhs -m manifest.scm

# Inside the shell. Installs pnpm into the project, not your home directory:
npm install --prefix .tools pnpm@10.34.9
export PATH="$PWD/.tools/node_modules/.bin:$PATH"

pnpm install
cp .env.example .env
pnpm dev             # http://localhost:3000 (HOST and PORT in .env)
```

Why these flags:
- `--container` isolates the shell from your system, so it uses only what's in `manifest.scm`. The project folder is shared with the container, so `node_modules/` and `data/` stay on disk between sessions.
- `--network` shares your machine's network with the container. pnpm can download packages, and your browser can open the dev server at `localhost`.
- `--emulate-fhs` adds `/lib` and `/lib64` to the container. npm packages such as libSQL, esbuild, and rollup ship prebuilt native binaries that expect those paths, and they fail to load without them.

Tips:
- Run `pnpm install` inside the Guix shell, not outside it, so the native binaries match the shell's environment.
- This project requires Node.js 26+. Check what your Guix channel provides with `guix show node`; the manifest does not pin or upgrade your channel. Guix is an optional development environment, not the production deployment format.
- Without a container, `guix shell -m manifest.scm` also works on most systems. If libSQL then fails with a missing `libstdc++.so.6` or `libgcc_s.so.1`, run `export LD_LIBRARY_PATH="$GUIX_ENVIRONMENT/lib"`.
- Playwright normally uses its downloaded Chromium. If that binary cannot run in your Guix environment, run E2E tests outside Guix or supply a compatible browser using `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. The Guix shell itself has not been validated by the container-deployment checks.

### Configuration (`.env`)
```bash
HOST=127.0.0.1          # 0.0.0.0 = reachable from your network; see "Network access"
PORT=3000
BODY_SIZE_LIMIT=32M     # total request body limit; 32 MiB by default

DATA_DIR=./data         # database, uploads, backups and session key
# TIMELINE_PASSWORD_FILE=/path/to/password-file

BACKUP_INTERVAL_MINUTES=5
BACKUP_KEEP=20
```

`DATABASE_URL`, `UPLOADS_DIR` and `BACKUP_DIR` can still override individual locations inside or outside `DATA_DIR`.

Uploads are limited to 25 MiB per file. Upload and ZIP-import endpoints accept raw file/archive bytes, with a 32 MiB total request-body limit by default (`pnpm start` supplies this default). The entire compressed ZIP, including archive metadata, must fit within that total. ZIP expansion also has a cumulative 1 GiB limit enforced during decompression, including when entry sizes are unknown or misreported. Archives exported with many files can exceed 32 MiB; to import one, raise `BODY_SIZE_LIMIT` and the matching nginx request-body limit together. Keep both limits bounded and leave the separate login limit in place.

Local archive backups check for changed timelines while the server is running. Retention is per timeline. Restoring an archive creates a new timeline rather than overwriting the original; archives include its referenced uploaded files. These archives are not a replacement for the hosted deployment's off-VM data snapshots.

---

## Scripts

| Command | Does |
|---|---|
| `pnpm dev` | Start the dev server |
| `pnpm build` / `pnpm start` | Build and run the production version locally |
| `pnpm test` | Vitest unit, service, adapter, and UI tests |
| `pnpm test:coverage` | Same, and fails if the coverage thresholds aren't met |
| `pnpm test:e2e` | Playwright login, access protection, persistence, CSRF, and logout checks |
| `pnpm test:deploy` | Password/image contract checks and deployment-script tests (Python 3 required) |
| `pnpm auth:password` | Generate a shared-password hash interactively |
| `pnpm lint` | ESLint and a Prettier check |
| `pnpm check` | Type-check |

Install the browser once with `pnpm exec playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an existing compatible Chromium. E2E checks build and start their own production server with disposable data; they do not use your live database. Deployment-script tests exercise orchestration with fake external commands, not a live GCE VM or Podman daemon.

To include isolated real-nginx proxy checks, run `TIMELINE_TEST_NGINX=/path/to/nginx pnpm test:deploy` with nginx and OpenSSL available. These checks use temporary loopback listeners and a generated test certificate, not live server configuration; they are skipped when the tools are unavailable.

---

## Project Structure

```
src/
  lib/
    domain/          # pure: dates, events, timelines, search, filter, layout, sorting
    services/        # use cases: timelines, events, backup, import/export
    adapters/
      db/            # TimelineStore (libSQL + Drizzle)
      files/         # FileStore (uploads)
      backups/       # BackupFiles (.zip archives on disk)
      export/        # pdf, zip archive
    ui/              # Svelte components: timeline view, panels, top bar
    server/main.ts   # composition root
  routes/            # pages and API endpoints (thin)
tests/
  domain/  services/  adapters/  ui/  e2e/
data/                # local DB, uploads, backups (git-ignored)
deploy/              # VM services, HTTPS, updates, backup/restore, operator guide
scripts/             # password hash generator
```

---

## Contributing

### Architecture

The app uses strict TypeScript, SvelteKit (`adapter-node`), SVG rendering, SQLite/libSQL with Drizzle migrations, and Zod boundary validation. Custom calendar arithmetic represents BC/AD dates and year/month/day precision without forcing timeline dates into native JavaScript `Date` values. Archives use fflate, Markdown uses marked and DOMPurify, and PDF export uses pdfmake.

Domain functions stay pure; services receive injected dependencies. Concrete adapters are wired in `src/lib/server/main.ts`. No DI container, external database, or separate state-management library is required. Domain, service, and adapter coverage thresholds remain at 100%.

Read [`AGENTS.md`](./AGENTS.md) first. In short: use pure functions, inject dependencies, keep functions small, keep code readable, and test everything.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE). The fonts in `static/fonts/` keep their own licenses (see the `OFL-*.txt` files there).
