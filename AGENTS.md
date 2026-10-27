
# AGENTS.md

Guidelines for any agent (human or AI) working in this codebase. Read [`spec.md`](./spec.md) for what to build and [`README.md`](./README.md) for the stack.

## Core Principles

1. **Readability over cleverness.** Write code a newcomer understands on first read. Optimize only when a measured problem exists.
2. **Simplicity over complexity.** Choose the simplest solution that works. Add an abstraction only when a second real use case appears.
3. **Functional where possible.** Prefer pure functions, immutable data, and composition.
4. **Dependency injection.** Modules receive what they need instead of reaching out and grabbing it.
5. **Small units.** Keep functions small, files small, and each one focused on a single responsibility.
6. **Full test coverage.** Every change ships with tests (see Testing).

## Functional Programming

- Prefer **pure functions**: the same input always gives the same output, with no side effects.
- **Do not mutate** arguments or shared state. Return new values instead.
- Use `const`; avoid `let` where possible; never use `var`.
- Keep **side effects at the edges**: DB, file system, network, DOM, and timers. Core logic stays pure.
- Plain data plus functions is the default. Avoid classes.
- Don't force FP where it hurts clarity. A clear loop beats an unreadable `reduce`.

```ts
// Good: pure, small, testable
const shiftEvent = (event: TimelineEvent, days: number): TimelineEvent =>
  ({ ...event, date: addDays(event.date, days) });

// Bad: mutates its input
function shiftEvent(event, days) { event.date.day += days; }
```

## Dependency Injection

- Pass dependencies (store, clock, file system, logger, ID generator) **as parameters** to factory functions.
- Business logic must **never** import a DB client directly or call `Date.now()` or `Math.random()`.
- Define dependencies as **types**, and provide a real and a fake implementation of each.
- Wire everything in **one composition root**: `src/lib/server/main.ts`. It is the only file that knows the concrete implementations.
- No DI container. Plain functions are enough.

```ts
type Deps = { store: TimelineStore; files: BackupFiles; clock: Clock };

export const makeBackupService = ({ store, files, clock }: Deps) => ({
  backupIfChanged: async (timelineId: string) => { /* ... */ },
});
```

Injected seams in this project:
- `TimelineStore`: the database (a local SQLite file via libSQL in v1)
- `FileStore`: uploaded images and documents
- `BackupFiles`: reading and writing backup `.zip` archives
- `TextMeasurer`: label width, used by the row-stacking layout
- `Clock`: the current time and the 5-minute backup interval
- `IdGenerator`: new IDs

## Functions & Files

- A function does **one thing**. If describing it needs "and", split it.
- Aim for functions under **~20 lines**; 40 lines is a hard smell.
- Use at most **3 parameters**. Beyond that, pass one options object.
- Nest at most **2 levels** deep. Use early returns.
- Keep files under **~200 lines**.
- Name things by what they do: `eventsInRange`, `parseImportJson`. Avoid names like `utils` or `handleData`.
- No dead code, no commented-out code, no unused exports.

## Project Structure

```
src/
  lib/
    domain/          # pure: dates, events, timelines, search, filter, layout, sorting
    services/        # use cases: combine domain logic with injected deps
    adapters/        # concrete I/O: db, files, backups, pdf, json
    ui/              # Svelte components (thin; logic lives in domain)
    server/main.ts   # composition root
  routes/            # SvelteKit pages and API endpoints (thin)
tests/               # mirrors src/lib, plus e2e/
```

- `domain/` imports nothing from `adapters/`, `services/`, or `ui/`.
- `ui/` and `routes/` never touch the DB directly; they go through services.

## Testing

- **100% line and branch coverage is enforced on `domain/`, `services/`, and `adapters/`.** CI fails below that.
- Exception: thin wrappers that only pass data to a third-party library (the pdfmake call, the zip library call) may be excluded from coverage with a comment explaining why. Keep them under ~20 lines, with no logic of their own.
- **UI** is covered by component tests (Testing Library) and end-to-end tests of the key flows: add an event, drag an event, edit in the right panel, search and filter, manage timelines, import/export, and restore a backup. Aim high, but there is no hard number.
- Every bug fix starts with a **failing test** that reproduces the bug.
- Service tests use **in-memory fakes** of the injected deps, not mocks of internals.
- Adapter tests run against a real temporary SQLite file.
- Tests must be **deterministic**: use a fixed clock and seeded IDs, and never touch the network.
- Test names describe behavior: `it("rejects dates before 20000 BC")`.
- Always cover these edge cases:
  - the 1 BC ↔ 1 AD boundary
  - the range limits
  - leap years
  - year-only and month-only precision
  - empty timelines
  - overlapping events
  - invalid imports (bad JSON, missing files in the archive)
  - links to events in another timeline, or to missing events (rejected)
  - shrinking a timeline's range so that events fall outside it
  - an event whose duration ends past the timeline's end

## Error Handling

- Validate at the boundaries (user input, imports, DB reads) with Zod. Trust data inside the domain.
- Domain functions return results (`{ ok: true, value } | { ok: false, error }`) instead of throwing.
- Never swallow errors. Show them to the user or log them with context.
- An error message says what went wrong and how to fix it.

## Readability Rules

- Prefer clear names over comments. When you do comment, explain **why**, not what.
- Use named constants, not magic numbers: `MIN_YEAR = -19999`, `BACKUP_INTERVAL_MS = 300_000`.
- Don't optimize prematurely, and don't write clever one-liners.
- Keep types strict: no `any`.

## Workflow

1. Read this file, `spec.md`, and the relevant code before changing anything.
2. Make the **smallest change** that solves the task.
3. Write tests alongside the code.
4. Run `pnpm lint`, `pnpm check`, and `pnpm test:coverage` before finishing.
5. Don't add a dependency without a clear reason.
6. Don't refactor unrelated code in the same change.
7. If you must break a rule here, leave a short comment explaining why.

## Definition of Done

- [ ] Tests added or updated, and the coverage thresholds pass
- [ ] Lint and type-check pass
- [ ] No new global state or hard-coded dependencies
- [ ] Functions are small and single-purpose
- [ ] Domain logic is pure
- [ ] The code is readable without an explanation
