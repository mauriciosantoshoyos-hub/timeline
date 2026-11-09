# Timeline

A single-user app for building and browsing horizontal timelines from **20,000 BC to 3000 AD**. Add events, drag them through time, style and tag them, link related events, and export to PDF or a `.zip` archive. Run it locally or host it behind one shared password; there are no user accounts. Data stays in a SQLite file and an uploads directory.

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

Production requires authentication by default. For a deliberately **local-only** production run, use `AUTH_MODE=disabled HOST=127.0.0.1 pnpm start`. For shared-password access, follow the authentication and hosted-deployment sections below.

### Your first timeline

1. Choose **New timeline**, give it a name, and set its date range.
2. Double-click empty space in the timeline, or use the add-event button, to create an event.
3. Select an event to edit its details in the right panel; drag it to change its date.
4. Scroll to zoom and drag empty space to pan. Search and tag filters apply to the selected timeline.
5. Export an archive to preserve its events and uploaded files; use PDF for a readable event list.

Dates can have year, month, or day precision. The interface uses BC/AD notation; a year-only event is positioned at the beginning of that year.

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

Generate a hash interactively, without putting the password in shell history:

```bash
pnpm auth:password
openssl rand -hex 32  # generate the separate session signing secret
```

Store the resulting hash and secret in your private configuration, not in Git or the container image:

```bash
AUTH_MODE=required
AUTH_PASSWORD_HASH=scrypt$<salt>$<digest>
AUTH_SESSION_SECRET=<random signing secret>
AUTH_COOKIE_SECURE=true
```

In a shell assignment or a shell-sourced deployment environment file, single-quote the hash so `$` is preserved. In Podman's `--env-file` (`/etc/timeline/app.env`), use the unquoted hash exactly as printed: that file is not a shell script. There are no default credentials.

Sessions expire after 24 hours. Use **Sign out** in the toolbar to remove the browser's session cookie. Changing the password hash or signing secret invalidates existing sessions after restarting the app. Sessions use HttpOnly, SameSite=Lax cookies; authenticated responses are not cacheable. Login is limited to five attempts per client per minute, 60 attempts in total per minute, and two concurrent password checks per app process. Login bodies have a separate 16 KiB limit checked before form parsing, including for chunked requests.

Secure cookies require HTTPS. For explicit local HTTP testing, set `AUTH_COOKIE_SECURE=false` **and** a loopback `ORIGIN`, such as `http://127.0.0.1:3000`; insecure cookies with a public origin are rejected. Production with missing or invalid authentication configuration returns 503 without opening the database. Mutating requests must carry a matching `Origin` header, including authenticated API calls. All application data is shared by everyone with the password.

### Hosting on Google Compute Engine

See **[the deployment guide](./deploy/README.md)** for a single Debian/Ubuntu VM with:

- Podman and systemd, using the root [`Containerfile`](./Containerfile).
- A static public IPv4 address, HTTPS, and automated certificate renewal; no domain required.
- Shared-password login and persistent host-mounted SQLite/uploads/local archives.
- Daily off-VM data snapshots to Google Cloud Storage, plus restore tooling.
- One update mechanism for manual deployment and a provider-independent Git trigger.

VM/bucket creation, IAM permissions, and firewall configuration are explicit operator steps. The tooling does not create cloud resources or embed cloud credentials. The app runs as a non-root container user; VM service administration requires root.

### Running in a Guix shell

The repo includes a [`manifest.scm`](./manifest.scm) with Node.js and the few system libraries the app needs. Guix doesn't package pnpm, so install it inside the shell with npm.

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

DATABASE_URL=file:./data/timeline.db

UPLOADS_DIR=./data/uploads
BACKUP_DIR=./data/backups
BACKUP_INTERVAL_MINUTES=5
BACKUP_KEEP=20
```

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
