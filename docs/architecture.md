# Architecture

How Sathi Sewa is put together. For the user-facing description see [`documentation.md`](documentation.md).

## Stack

| Layer | Choice |
|---|---|
| Frontend | Vanilla HTML / CSS / JavaScript (ES modules) in `src/public/`, no build step |
| Map | Leaflet 1.9.4 (bundled in `src/public/vendor/leaflet`) with OpenStreetMap tiles |
| Directions | Free OpenStreetMap routing servers (`routing.openstreetmap.de`: walk, bike, car), called from the browser |
| Server | Node.js (>= 22.5), plain `node:http` + `node:https`, **no runtime dependencies** |
| Database | One JSON file, `src/server/data/database.json` (see below) |
| Realtime | Server-Sent Events (`/api/events`); events only say "refresh", the page re-fetches its own filtered state |
| Auth | Email + password (scrypt), opaque random session tokens (only their SHA-256 is stored), HttpOnly cookie |
| Access | Same Wi-Fi: `http://<computer-ip>:3000`, redirected to a self-signed `https://<computer-ip>:3443` (phones only allow location / camera on secure pages) |
| Languages | English + Nepali (full interface) |

## Folder layout

```
src/server/        index.js (HTTP/HTTPS, routes), auth.js, jobs.js, presence.js, geo.js, events.js, db.js
src/server/migrations/   numbered .sql files that build the schema
src/server/data/   RUNTIME ONLY, git-ignored: database.json, uploads/, tls/, server.log
src/public/        the whole website (index.html = login, home.html = main app), css/, js/, vendor/leaflet/
docs/              this documentation, screenshots, project spec
assets/            logo source and design reference images
```

## Request flow

```
 Browser (phone / laptop)                          Node server (src/server)
 ─────────────────────────                          ───────────────────────────────
 pages + JS + CSS  ───────── GET /… ───────────────▶ static files from src/public
 fetch('/api/…')   ───────── JSON over HTTPS ──────▶ index.js  ─▶ auth.js / jobs.js / presence.js
 EventSource       ◀──────── "refresh" events ────── events.js  (one stream per open page)
                                                        │
 Leaflet map ◀── OpenStreetMap tiles                    ▼
 Route line  ◀── routing.openstreetmap.de          db.js: in-memory SQL engine
                                                        │  loaded from / saved to
                                                        ▼
                                              src/server/data/database.json  (+ .bak)
                                              src/server/data/uploads/       (photos)
```

## The database is a JSON file

`database.json` holds **every table as a list of rows** and is the only thing stored on disk
(photos are separate image files next to it).

To keep the existing queries, constraints and triggers working, `db.js`:

1. builds the schema in an in-memory SQL engine (`node:sqlite`) from `src/server/migrations/*.sql` at start,
2. loads the rows from `database.json` into it (categories, tasks first; users last, so stored rating totals win),
3. after **every change** rewrites the file ~100 ms later: written to `database.json.tmp`, previous version kept as
   `database.json.bak`, then renamed into place (never half-written),
4. flushes pending changes on `SIGINT` / `SIGTERM` / exit.

If `database.json` is unreadable it restores from the `.bak`; if both are unreadable the server refuses to start and
leaves them untouched. Override the location with the `DB_PATH` environment variable.

## Task lifecycle

```
OPEN ──(poster accepts a helper)──▶ ASSIGNED ──(poster presses Completed)──▶ COMPLETED
  │                                                                              │
  └──(poster deletes)──▶ DELETED                       both people rate each other (1–5 stars)
```

* Only the poster can delete (while OPEN) and complete (while ASSIGNED).
* Accepting is one transaction: the chosen applicant becomes `ACCEPTED`, every other applicant `NOT_SELECTED`
  and is notified, the job becomes `ASSIGNED`.
* Database triggers enforce legal status changes, freeze a job's fields after it is no longer OPEN, count
  `completed_count` exactly once, and only allow ratings from the two participants of a COMPLETED job
  (one rating each).

## Location & privacy model

| Who sees what | Data |
|---|---|
| Everyone signed in | An **approximate** spot only: exact coordinates are snapped to a ~330 m grid cell plus a fixed per-person offset (`geo.js`), so the real spot can't be recovered by watching a dot move. Job pins show the poster's approximate spot; people currently in a mode appear as dots with a dashed "approximate area" circle. |
| The two people of an **accepted** job | The helper receives the poster's exact spot (to follow directions). The poster receives the helper's **live** exact position, only while the job is ASSIGNED. |
| Nobody else, ever | Exact coordinates, phone number (unless its owner ticked "Share my phone number" and the job is accepted), email. |

Who is currently on the map is held **in memory only** (`presence.js`) and expires after 75 s without a heartbeat
(or immediately when the page closes / the person logs out).
The radius slider (300 m – 3 km) only filters what is drawn; it never changes what the server sends.

## Realtime

`GET /api/events` keeps one Server-Sent-Events stream per open page. After any change the server sends a bare
`refresh` event to the affected people; the page calls `GET /api/state` and redraws only if the result differs
(so a redraw can't swallow a click). People on the map have their own change signal so the job lists are not
redrawn for every moving dot. After a reconnect the page always re-fetches the full state first.

## Security notes

* Passwords: scrypt with a per-user salt; sessions: random 256-bit tokens, only the SHA-256 is stored.
* Cookie: `HttpOnly; SameSite=Lax`, session cookie by default (12 h server limit) or 30 days if the person chose
  "Stay signed in".
* Rate limits: 20 requests/minute/IP on sign-up, login and password recovery, 240/minute on other writes.
* Password recovery: 5 one-time recovery codes shown once at sign-up (no email service needed); wrong attempts lock the account for a while.
* Uploads: JPEG signature checked, size-capped (profile 300 KB, job photos 400 KB, max 5 per job).
* The database file contains password hashes, emails and phone numbers: it lives in the git-ignored `src/server/data/`.
