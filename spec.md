# Timeline App — Spec v0.2

## 1. Overview
A single-user app that runs on your machine for building and browsing horizontal timelines from **20,000 BC to 3000 AD**. There is no authentication. Data lives in a database that is either a local file or a remote server.

Expected scale: **dozens to hundreds of events per timeline**.

## 2. Layout
```
┌──────────────────────────────────────────────────────────┐
│ Top bar: [Search] [Tag filter ▾] [Visible range: from–to]│
├──────────┬──────────────────────────────┬────────────────┤
│ Left     │                              │ Right panel    │
│ panel    │   Timeline view              │ (event detail) │
│ (hidable)│   ──|────|────|────|────     │ opens on click │
└──────────┴──────────────────────────────┴────────────────┘
```

## 3. Timeline View
- A horizontal line with tick marks and labels that adjust to the zoom level: millennia → centuries → decades → years → months → days.
- **Zoom** with the mouse wheel. **Pan** by dragging empty space.
- Each event is a marker pointing to its date. An event with a duration is drawn as a bar spanning its start to its end.
- Overlapping events stack into rows so none are hidden.
- The view cannot scroll past the active timeline's start and end dates.

## 4. Dates
- Precision can be **year, month, or day**.
- Years are stored as **astronomical integers**: 1 BC = 0, 2 BC = −1, and so on. The UI displays years as BC/AD.
- Calendar: proleptic Gregorian.
- Valid range: 20,000 BC (`-19999`) to 3000 AD (`3000`).
- For positioning and sorting, a date is converted to a **day number** (days since a fixed epoch). This is a pure function.
- Don't use the native JS `Date` type for timeline dates.

## 5. Events
An event belongs to **exactly one timeline**.

### 5.1 Fields
| Field | Type | Notes |
|---|---|---|
| title | text | required |
| date | year / month? / day? + precision | required |
| duration | number + unit (days / months / years) | optional; 0 = point event |
| summary | short text | shown on hover |
| description | markdown | |
| tags | list of strings | user-defined |
| style | font, text color, fill color, shape | shapes: circle, square, diamond, bar |
| attributes | ordered list of custom fields | see 5.2 |

### 5.2 Custom Attribute Types
Each attribute has a **label** and a **value**.
- **Text**
- **Image**: an uploaded file or a URL
- **Document**: an uploaded file
- **URL**
- **Link to event**: can point to an event in any timeline; clicking it opens that event.
- **Link to timeline**: clicking it opens that timeline.

### 5.3 Interactions
- Double-click empty space, or use the "+" button, to add an event at that date.
- Drag an event horizontally to change its date. It snaps to the current zoom level's increment.
- Hover shows the title and summary.
- Click opens the right panel.

## 6. Right Panel
- Opens when an event is clicked.
- Shows every field, and every field is editable. Changes save on blur or Enter.
- Actions: delete (with confirmation), duplicate, close.

## 7. Left Panel (collapsible)

### 7.1 Timelines
- Create, edit (name, start date, end date), and delete (with confirmation; this also deletes the timeline's events).
- Start and end dates must be within 20,000 BC – 3000 AD, and the start must come before the end.
- An event's date must fall within its timeline's range.
- Selecting a timeline loads it.

### 7.2 Import / Export
- **JSON**
  - Exports one timeline with all of its events, styles, tags, and attributes.
  - Includes a `schemaVersion` field.
  - Imports are validated before anything is saved, and an import always creates a new timeline.
- **PDF**
  - A **vertical list of events**.
  - Sort by date or by title, ascending or descending.
  - Includes the events that match the current search and tag filter, or all events.
  - Each entry shows the title, date, duration, tags, summary, and description.

### 7.3 Backups
- A list of backups with timestamps.
- **Restore** brings a backup back as a new timeline, so nothing is overwritten.

## 8. Top Bar
- **Search**: matches the title, summary, description, and text attributes. Matching events are highlighted, and a result list lets you jump to each one.
- **Tag filter**: multi-select; shows events that have **any** of the selected tags.
- **Visible range**: from and to inputs that zoom the view to fit, plus a "fit all events" button.

## 9. Auto Backup
- Every 5 minutes, if a timeline has changed since its last backup, save it as a JSON file in the local backup folder. The file uses the same format as JSON export.
- Keep the last N backups per timeline (configurable, default 20).
- Backups live on your machine, so they survive a remote database problem.

## 10. Data & Storage
- The app accesses data only through a storage adapter interface (`TimelineStore`).
- v1 has one implementation, **libSQL**, which works for both cases:
  - **Local**: a SQLite file (`file:./data/timeline.db`)
  - **Remote**: a libSQL server such as Turso or self-hosted `sqld` (`libsql://…`)
- Tables:
  - `timelines` (id, name, start, end)
  - `events` (id, timeline_id, title, date fields, duration, summary, description, style)
  - `event_attributes` (id, event_id, position, type, label, value)
  - `event_tags` (event_id, tag)
- Uploaded images and documents are stored in a local folder.

## 11. Non-Functional
- Smooth pan, zoom, and drag with up to ~1,000 events.
- Runs in a modern desktop browser on localhost.
- Single user, no authentication.
- Follows the practices in `AGENTS.md`.

## 12. Out of Scope (v1)
- Postgres or other databases (possible later through the adapter)
- Undo/redo
- Drawn connector lines between linked events
- Multi-user use, mobile layout, non-Gregorian calendars
