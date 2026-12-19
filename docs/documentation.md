# Sathi Sewa: Project Documentation

**Real-time community task marketplace for Nepal** · Team **Triforge** · ISTS Catalyst Hackathon

> *Sathi Sewa* ("friend's service") connects people who need a small job done with nearby people who are
> looking for work, on a live street map, in English and Nepali.

---

## 1. The problem

Many people in Nepal are jobless or under-employed, while at the same time ordinary households need small jobs done
(carrying boxes, repairs, cleaning, gardening, tutoring, deliveries). Today those two groups find each other only
through word of mouth. There is no quick, trustworthy way to say *"I need help here, now"* or *"I can work near
here, today"*, and no way to see who is actually nearby.

## 2. Our solution

Sathi Sewa is a mobile-first website with **two modes** on one screen:

* **Looking for Help**: post a task (what, how long, how much, where) and choose among the people who apply.
* **Apply to Help**: search nearby jobs, read the details and photos, apply, and once accepted get directions to the job.

Everything happens on a **live OpenStreetMap** map. Both people see each other's *approximate* position while
browsing; once a job is accepted, they share the exact spot / live position, but only with each other.
At the end the poster marks the job completed and both people rate each other, which builds a reputation
(average rating and "jobs done") for every account.

## 3. Features

| Area | What it does |
|---|---|
| Language | First screen asks English or Nepali; the whole interface switches, and it can be changed any time in the account panel. |
| Accounts | Sign up with name, email, date of birth, phone and password; terms & conditions; profile photo (camera or file); "Stay signed in?" choice. |
| Password recovery | 5 one-time recovery codes are shown once at sign-up and can reset the password later (no email service needed). |
| Permissions | One screen asks for location, camera and microphone; each can be changed later in the account panel. |
| Post a task | Title, detailed description, category, duration, time until applications close, payment (NPR, fixed / hourly / negotiable), destination, up to 5 photos, special requirements, notes. A **Clear** button empties the whole form at once. |
| Apply to help | Keyword search (forgives small typos), full job details with photos, **Apply** / **Cancel help**, "Applied Jobs" list. |
| Live map | Leaflet + OpenStreetMap. You are the dot in the middle: **blue** in Looking for Help, **red** in Apply to Help. A radius slider (300 m – 3 km) draws a circle and zooms the map to it. |
| Nearby people | Jobs appear as pins at the poster's *approximate* spot; people currently in the other mode appear as dots with a dashed "approximate area" circle. |
| After accepting | The helper gets a **route** to the poster's place (walk / bike / drive, distance and time); the poster follows the helper's **live position**. |
| Completion & ratings | Only the poster can press **Completed**; the job disappears for both and each person rates the other 1–5 stars. Accounts show average rating and jobs done. |
| Notifications | Live cards: someone applied, you were accepted, not selected, job completed. |
| Live updates | Everything updates on every device without refreshing (Server-Sent Events). |

## 4. Using the application

### Sign in
![Login on a laptop](screenshots/01-login-desktop.jpg)

<img src="screenshots/02-login-phone.jpg" width="240"> <img src="screenshots/03-signup-phone.jpg" width="240">

### Looking for Help: post a task
The map shows you in the middle (blue), the radius circle, and people currently in *Apply to Help* as red dots.
Pull the panel up to post a task; **Clear** (top right of the form) empties every box.

![Looking for Help map](screenshots/04-looking-for-help-map-desktop.jpg)

![Post a task form](screenshots/06-post-a-task-form-desktop.jpg)

### Apply to Help: find work
Jobs nearby appear as blue pins; people in *Looking for Help* as blue dots.

![Apply to Help map](screenshots/07-apply-to-help-map-desktop.jpg)

Selecting a job shows every detail and the poster's photos (tap a photo to see it full size):

<img src="screenshots/09-job-details-with-photos-phone.jpg" width="240"> <img src="screenshots/10-job-photo-full-size.jpg" width="240">

### After the poster accepts a helper
The helper sees the way to the poster's place with distance and time, and can switch between Walk, Bike and Drive:

![Route to the poster](screenshots/12-route-to-the-poster-desktop.jpg)

The poster sees the helper moving live (red pulsing pin) with the distance:

<img src="screenshots/15-live-helper-on-poster-map-phone.jpg" width="260">

### Rating and account
When the poster presses **Completed**, both people get a rating prompt, and the account panel shows the average rating,
jobs done, language, permissions and phone-sharing choice.

<img src="screenshots/11-rate-the-poster.jpg" width="240"> <img src="screenshots/16-account-panel-phone.jpg" width="240"> <img src="screenshots/17-nepali-interface-phone.jpg" width="240">

## 5. How it works

```
Browser ── HTTPS + JSON ──▶ Node.js server ──▶ database.json (all tables) + uploads/ (photos)
   ▲                              │
   └──── "refresh" events (SSE) ──┘        Leaflet ◀── OpenStreetMap tiles / routing
```

* **Frontend**: vanilla JavaScript modules (no framework, no build step), Leaflet map.
* **Backend**: a single Node.js process, no runtime dependencies. It serves the website, the JSON API and the live stream.
* **Database**: one JSON file holding every table; an in-memory SQL engine runs the queries and rules, and the file
  is rewritten atomically (with a `.bak`) after every change. See [`architecture.md`](architecture.md).
* **Same Wi-Fi access**: the server prints a phone URL; plain http is redirected to a self-signed https address because
  phones only allow location and camera on secure pages.

### Task life-cycle
`OPEN → ASSIGNED → COMPLETED` (or `DELETED` while still OPEN). Accepting a helper is one transaction, so two people can
never be accepted for the same job, and database triggers reject illegal status changes and invalid ratings.

## 6. Privacy and safety

* Others only ever see an **approximate** place (snapped to a ~330 m cell + fixed offset), never your exact coordinates.
* Exact spots are shared **only between the two people of an accepted job**: the poster's place with the helper, the
  helper's live position with the poster, and only while the job is active.
* Phone number is hidden unless its owner ticks "Share my phone number" **and** the job is accepted.
* Who is on the map is kept in memory only and disappears when the page closes or after 75 s of silence.
* Passwords are stored as salted scrypt hashes; sessions are random tokens (only their hash is stored); rate limits
  protect sign-up, login and recovery; uploads are checked for type and size.

## 7. API reference

All endpoints are JSON over HTTP(S); the session is an HttpOnly cookie. "Auth" = signed in and terms accepted.

| Method & path | Auth | Purpose |
|---|---|---|
| `POST /api/signup`, `/api/login`, `/api/forgot`, `/api/logout` | no | Account actions (`forgot` resets the password with a recovery code) |
| `GET /api/me` | cookie | Current user |
| `POST /api/terms`, `/api/session` | cookie | Accept terms; "stay signed in" choice |
| `GET/POST/DELETE /api/avatar[/id]` | cookie | Profile photo |
| `GET /api/state` | yes | My jobs, open jobs, applied jobs, notifications, ratings to give, profile, people nearby, live helper |
| `GET /api/events` | yes | Server-Sent Events stream ("refresh") |
| `POST /api/jobs` | yes | Post a task (with my location) |
| `POST /api/jobs/:id/photos` · `GET /api/jobs/photos/:photoId` | yes | Upload (poster) / view (anyone signed in) a job photo |
| `DELETE /api/jobs/:id` | poster | Delete an OPEN job |
| `POST /api/jobs/:id/apply` · `/cancel` | helper | Apply / cancel help |
| `POST /api/jobs/:id/accept` | poster | Accept one applicant |
| `POST /api/jobs/:id/complete` | poster | Mark the job completed |
| `POST /api/jobs/:id/rate` | both | Rate the other person (1–5), once |
| `POST /api/presence` | yes | Report my mode and position (shown to others only approximately) |
| `POST /api/language`, `/api/consent`, `/api/notifications/read` | yes | Settings and notifications |

## 8. Data model

The database file contains these tables (rows as JSON). The ones the application uses today:

`users` · `sessions` · `categories` · `tasks` · `task_photos` · `applications` · `ratings` · `notifications`

The schema also contains tables prepared for later phases but not yet used by the interface:
`invitations`, `contact_consents`, `live_locations`, `disputes`, `reports`, `violations`, `appeals`, `blocks`,
`realtime_events`, `audit_log`. Database triggers (in `src/server/migrations`) enforce the task state machine,
freeze a job after it is assigned, count completed jobs once, and accept ratings only from the two participants of a
completed job.

## 9. Project structure

```
Hackathon_work/
├── README.md              title, team, problem, solution, setup and run instructions
├── documentation.pdf      this documentation as a PDF
├── LICENSE
├── .gitignore
├── package.json           Node.js version and the start script (no runtime dependencies)
├── src/
│   ├── server/            Node.js server: index.js, auth.js, jobs.js, presence.js, geo.js, events.js, db.js, migrations/
│   └── public/            the website: index.html (login), home.html (app), css/, js/, vendor/leaflet/
├── hardware/              not applicable (software-only project)
├── docs/                  documentation.md, architecture.md, screenshots/, project spec
└── assets/                logo source image
```

## 10. Set-up and run

Requires **Node.js 22.5 or newer** (uses the built-in `node:sqlite` engine). There is nothing to `npm install`.

```bash
git clone https://github.com/cwouds1/ISTS_Catalyst_hackathon.git
cd ISTS_Catalyst_hackathon
cp .env.example .env      # optional
npm start
```

* Laptop: <http://localhost:3000>
* Phone on the same Wi-Fi: open the address printed in the terminal (`On a phone (same Wi-Fi) open: …`). It switches to
  `https` automatically; accept the one-time certificate warning, then allow location.

| Environment variable | Default | Meaning |
|---|---|---|
| `PORT` / `HTTPS_PORT` | 3000 / 3443 | HTTP and HTTPS ports |
| `HOST` | `::` | Interface to listen on |
| `DB_PATH` | `src/server/data/database.json` | Where the JSON database (and the `uploads/` folder next to it) lives |
| `TEST_MODE` | `0` | `1` = signing up again with an existing email/phone **replaces** that account (handy for demos) |

To reset everything, stop the server and delete `src/server/data/database.json` and `src/server/data/uploads/`.

## 11. Testing

During development every feature was checked with automated scripts (kept outside this repository):
API tests for sign-up, login, jobs, applications, privacy, ratings and live events; headless-Chrome tests that click
every button on desktop and phone screen sizes in both languages (a 106-check "is every control visible and
clickable" audit); tests for the map, radius, approximate locations, routes and live helper; and a storage test that
stops and restarts the server (including a hard kill and a damaged file) and checks that nothing is lost.

## 12. Known limitations and future work

* Not built yet: reporting / blocking / disputes screens (their tables exist), operating-system push notifications,
  in-app chat, online payment.
* The server is meant to run on one computer. Netlify hosts only static files, so a public deployment needs a small
  server host (the JSON database is a single file that moves with it).
* A phone browser may pause location sharing when the screen is locked or the page is in the background; the helper
  should keep the page open so the poster can follow them.
* Route lines come from the free OpenStreetMap routing servers and need internet access.
* The JSON database rewrites the whole file on each change, which is fine for a community-sized demo but is not meant
  for very large data.

## 13. Team and credits

**Team Triforge**. Tools used by the team: Claude, Visual Studio Code, Codex, Docker, ChatGPT, GitHub and Microsoft Word.
Open-source / open-data: [Leaflet](https://leafletjs.com) (BSD-2-Clause), [OpenStreetMap](https://www.openstreetmap.org)
data and tiles (© OpenStreetMap contributors, ODbL) and the OpenStreetMap routing servers.
