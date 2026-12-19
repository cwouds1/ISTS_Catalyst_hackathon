# Architecture (Phase 1)

## Stack (decided)
| Layer | Choice |
|---|---|
| Frontend | Vanilla HTML/CSS/JS in `public/`, Leaflet + OpenStreetMap tiles |
| Server | Node.js (Express) on the developer's own computer |
| Database | SQLite (single file, transactions) |
| Realtime | WebSockets served by the same Node process |
| Auth | Email + password, hashed; opaque session tokens (hash stored) |
| Access | Same Wi-Fi: `http://<computer-ip>:3000` |
| Languages | English + Nepali (full UI) |

Netlify cannot run this server (static hosting only). GitHub is used for version control.

## Folder layout
```
server/migrations/  numbered .sql files (001_init.sql)
server/src/         API, auth, websocket, services (Phase 2+)
public/             static frontend (Phase 2+)
docs/               design docs
```

## Task state machine (enforced by DB triggers)
```
OPEN -> RESERVED -> ASSIGNED -> WORKER_COMPLETED -> COMPLETED
  |        |  (decline/expire -> OPEN)    |              |
  |        |                              +--> DISPUTED -+--> COMPLETED / CANCELLED
  +--> DELETED / CANCELLED
```
- Edits allowed only in `OPEN` (trigger `trg_task_frozen`).
- Public map/feed show only `OPEN` tasks.
- `completed_count` increments in a trigger exactly once, on entry to `COMPLETED`.

## Atomic assignment design
1. Creator selects applicant -> one `BEGIN IMMEDIATE` transaction:
   `UPDATE tasks SET status='RESERVED', version=version+1 WHERE id=? AND status='OPEN' AND creator_id=?`
   (0 rows changed = someone else got there first -> abort), mark application `SELECTED`,
   others `NOT_SELECTED`, insert `PENDING` invitation.
2. Partial unique index `uq_one_live_invitation` makes a second live invitation impossible even if app code has a bug.
3. Worker accepts -> transaction: invitation `PENDING`->`ACCEPTED` (checks worker id and not expired),
   task `RESERVED`->`ASSIGNED` with `assigned_worker_id`.
4. Decline/expiry -> invitation closed, task back to `OPEN` (if creator wants it open and deadline allows).
SQLite serialises writers, so concurrent attempts cannot both win.

## Privacy model (3 levels)
| Level | Who | Data |
|---|---|---|
| Public | anyone | `public_lat/lng` (fuzzed ~300-500 m, rounded server-side), title, pay, no phone/address |
| Availability | opted-in workers | fuzzed position only; off by default; off = removed immediately |
| Private | creator + assigned worker | `exact_lat/lng`, `destination_text`, phone (only if `contact_consents.granted`), live location (only if `live_locations.consent`) |
Exact columns are never selected by public API queries. Live locations are deleted when a task completes/cancels.
Search radius (500 m-3 km) only filters results; it never changes what fields are returned.

## Realtime design
- Channels: `public` (fuzzed, OPEN-task events) and `user:<id>` (private, authenticated socket only).
- Every event is written to `realtime_events` with a monotonic `seq` before being pushed.
- Client keeps last `seq`; on reconnect it fetches full current state via REST, then resumes from `seq`
  (duplicates ignored by `seq`; gaps trigger a full reload). Subscribe first, then fetch, buffer events in between.
- Map markers updated in place, keyed by task/user id; stale ones removed on `deleted`/status-change events.

## Reputation & moderation
- Ratings: one per participant per COMPLETED task, 1-5, review <=500 chars (trigger-enforced).
- Reports -> reported user responds -> moderator review -> `violations` row only if upheld -> appeals.
  Unanswered reports are never treated as proof. No automatic bans.
- Completion silence: `completion_deadline` flags the task for admin review; never auto-confirms.

## Known limitations / decisions
- Phone browsers often block geolocation on plain `http://<ip>`; Phase 4 will add a local-HTTPS option.
- Email verification needs SMTP; without it links print to the server console.
- "Phone contacts" permission is not available to web apps; omitted (optional invite feature later).
- No payments: amounts are agreed prices, paid off-platform.
