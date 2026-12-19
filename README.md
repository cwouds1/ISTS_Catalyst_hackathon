# Community Task Marketplace

Real-time, mobile-first marketplace where people post small jobs and nearby workers apply.
Stack: vanilla JS + Leaflet frontend, Node.js server, SQLite, WebSockets. English and Nepali.

## Status
Phase 1 (architecture + database) complete. Login and sign-up (email, phone, password) work. No email verification or password reset. See `docs/ARCHITECTURE.md`.

## Run locally
```
npm install
cp .env.example .env        # optional
npm start                   # http://localhost:3000
```

## Phases
1 Architecture & DB · 2 Auth & profiles · 3 Tasks · 4 Map & geolocation · 5 Applications & assignment ·
6 Realtime · 7 Completion & reputation · 8 Notifications & moderation · 9 UI polish · 10 Testing & deploy

## Test the Phase 1 schema (needs only sqlite3)
```
sqlite3 /tmp/test.db < server/migrations/001_init.sql
```
Copy `.env.example` to `.env` before running the server (Phase 2+). Node.js 20+ required from Phase 2.
