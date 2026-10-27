# Timeline

A single-user app for building and browsing horizontal timelines from **20,000 BC to 3000 AD**. You can add events, drag them through time, style them, tag them, link them to other events in the same timeline, and export to PDF or a `.zip` archive. Data is stored in a local SQLite file.

- What the app does: [`spec.md`](./spec.md)
- How we write code: [`AGENTS.md`](./AGENTS.md)

---

## Tech Stack

The stack was chosen to fit `AGENTS.md`: simple, readable, functional-friendly, easy to inject dependencies into, and easy to test.

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** (strict) | Precise types for dates, events, and adapters. |
| Framework | **SvelteKit** (`adapter-node`) | One project holds the UI and a small server that talks to the DB. Little boilerplate, so components stay small. |
| Timeline rendering | **SVG** + custom viewport/tick math | At hundreds of events, SVG is fast enough and much simpler than Canvas. Events are real elements, so they're easy to click, drag, style, and test. Zoom, pan, and ticks are small pure functions in `domain/` (d3's time scales use JS `Date`, which can't represent years before 0 reliably). |
| Dates | **Custom `domain/dates` module** | Date libraries break before year 0. We store `{ year, month?, day?, precision }` and convert to a day number with a small pure function. |
| Database | **SQLite** via `@libsql/client` | A local file (`file:`). libSQL leaves the door open to a remote server later without changing the schema. |
| DB access | **Drizzle ORM** | Typed queries, migrations, and no magic. Sits behind the `TimelineStore` adapter. |
| Validation | **Zod** | Validates user input, imports, backups, and DB rows. The Zod schema doubles as the `timeline.json` format. |
| Archives | **fflate** | Small, dependency-free zip library for export, import, and backup archives. |
| Markdown | **marked** + **DOMPurify** | Renders the description field safely. |
| PDF export | **pdfmake** | Builds the PDF as plain data, which suits the functional style. It handles text wrapping and page breaks for the event list. |
| Tests | **Vitest** + `@vitest/coverage-v8` | Fast and TypeScript-native. Coverage thresholds are set per folder. |
| Component tests | **@testing-library/svelte** | Tests behavior, not internals. |
| End-to-end tests | **Playwright** | Covers the key user flows. |
| Lint / format | **ESLint** + **Prettier** | |
| Type check | **svelte-check** | |
| Package manager | **pnpm** | |

### Deliberately left out
- **Canvas**: not needed at this scale, and harder to test.
- **Remote databases (Turso / `sqld`) and Postgres**: not needed for a single-user local app. Either can be added later behind `TimelineStore`.
- **A state management library**: Svelte stores and pure functions are enough.
- **A DI container**: plain factory functions are wired in `src/lib/server/main.ts`.
- **Auth**: the app is single-user and runs on your own machine.

---

## Getting Started

### Requirements
- Node.js 20+
- pnpm 9+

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

### Display settings
Use the two buttons at the top right:
- **Moon/sun:** switches between light and dark mode.
- **Display settings** (the **T** button): choose **System**, **Light** or **Dark**, and set the text size from 85% to 150%. Keyboard shortcuts: <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>+</kbd> / <kbd>−</kbd> / <kbd>0</kbd>.

Text size scales the whole interface, including the timeline drawing. Both settings are saved in the browser (`localStorage`), so each browser keeps its own. Press <kbd>/</kbd> to jump to search.

### Network access: localhost or 0.0.0.0
The app has no login. By default it listens only on `127.0.0.1`, so only your own machine can reach it.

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
Settings are applied in this order of priority: command-line flags, then variables set in the shell, then `.env`, then the defaults. `pnpm start` stops with an error if `PORT` isn't a number from 1 to 65535. Both servers stop with an error if the port is already in use.

To find this machine's IP on Linux, run `ip -4 addr` or `hostname -I`. If another device can't connect, check that your firewall allows the port.

> **Warning:** with `HOST=0.0.0.0`, anyone who can reach that address can read, change, and delete your timelines. Only do this on a network you trust. Never forward the port through your router or expose it to the internet. To check what's listening, run `ss -ltn | grep ':3000'`. `127.0.0.1:…` means this machine only; `0.0.0.0:…` or `*:…` means every network interface.

### Running in a Guix shell

The repo includes a [`manifest.scm`](./manifest.scm) with Node.js and the few system libraries the app needs. Guix doesn't package pnpm, so install it inside the shell with npm.

```bash
# From the project root:
guix shell --container --network --emulate-fhs -m manifest.scm

# Inside the shell. Installs pnpm into the project, not your home directory:
npm install --prefix .tools pnpm@10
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
- Vite needs Node.js 20.19 or later. Check what your Guix channel provides with `guix show node`.
- Without a container, `guix shell -m manifest.scm` also works on most systems. If libSQL then fails with a missing `libstdc++.so.6` or `libgcc_s.so.1`, run `export LD_LIBRARY_PATH="$GUIX_ENVIRONMENT/lib"`.
- Playwright (`pnpm test:e2e`) downloads its own Chromium, which doesn't run under Guix. Run end-to-end tests outside Guix, or add `ungoogled-chromium` to the manifest and point Playwright at it with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

### Configuration (`.env`)
```bash
HOST=127.0.0.1          # 0.0.0.0 = reachable from your network; see "Network access"
PORT=3000

DATABASE_URL=file:./data/timeline.db

UPLOADS_DIR=./data/uploads
BACKUP_DIR=./data/backups
BACKUP_INTERVAL_MINUTES=5
BACKUP_KEEP=20
```

---

## Scripts

| Command | Does |
|---|---|
| `pnpm dev` | Start the dev server |
| `pnpm build` / `pnpm start` | Build and run the production version locally |
| `pnpm test` | Unit, service, adapter, and component tests |
| `pnpm test:coverage` | Same, and fails if the coverage thresholds aren't met |
| `pnpm test:e2e` | Playwright end-to-end tests |
| `pnpm lint` | ESLint and a Prettier check |
| `pnpm check` | Type-check |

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
```

---

## Contributing

Read [`AGENTS.md`](./AGENTS.md) first. In short: use pure functions, inject dependencies, keep functions small, keep code readable, and test everything.
