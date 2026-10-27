# Timeline

A single-user app for building and browsing horizontal timelines from **20,000 BC to 3000 AD**. You can add events, drag them through time, style them, tag them, link them to other events or timelines, and export to PDF or JSON. Data is stored in a local file or a remote database.

- What the app does: [`SPEC.md`](./SPEC.md)
- How we write code: [`AGENTS.md`](./AGENTS.md)

---

## Tech Stack

The stack was chosen to fit `AGENTS.md`: simple, readable, functional-friendly, easy to inject dependencies into, and easy to test.

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** (strict) | Precise types for dates, events, and adapters. |
| Framework | **SvelteKit** (`adapter-node`) | One project holds the UI and a small server that talks to the DB. Little boilerplate, so components stay small. |
| Timeline rendering | **SVG** + **d3-scale** / **d3-zoom** | At hundreds of events, SVG is fast enough and much simpler than Canvas. Events are real elements, so they're easy to click, drag, style, and test. d3 handles only the zoom and scale math. |
| Dates | **Custom `domain/dates` module** | Date libraries break before year 0. We store `{ year, month?, day?, precision }` and convert to a day number with a small pure function. |
| Database | **libSQL** via `@libsql/client` | One SQLite dialect covers both cases: a local file (`file:`) or a remote server such as Turso or `sqld` (`libsql://`). That means one schema and one adapter. |
| DB access | **Drizzle ORM** | Typed queries, migrations, and no magic. Sits behind the `TimelineStore` adapter. |
| Validation | **Zod** | Validates user input, JSON imports, backups, and DB rows. The Zod schema doubles as the JSON file format. |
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
- **Postgres**: libSQL covers both local and remote. Another database can be added later behind `TimelineStore`.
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
pnpm db:migrate
pnpm dev             # http://localhost:5173
```

### Configuration (`.env`)
```bash
# Local file (default)
DATABASE_URL=file:./data/timeline.db

# Or a remote libSQL server (Turso / sqld)
# DATABASE_URL=libsql://your-db.example.com
# DATABASE_AUTH_TOKEN=...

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
| `pnpm db:migrate` | Apply database migrations |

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
      backups/       # BackupFiles (JSON on disk)
      export/        # pdf, json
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
