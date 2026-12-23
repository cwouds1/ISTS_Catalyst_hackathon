# Sathi Sewa: Real-time Community Task Marketplace

**Team Triforge** · ISTS Catalyst Hackathon

**Team Members** Sarthak Adhikari, Sankalpa Poudel, Pratyush Bhandari

![Sathi Sewa](docs/screenshots/12-route-to-the-poster-desktop.jpg)

## Problem
Many people in Nepal are jobless or under-employed, while households around them need small jobs done (carrying,
repairs, cleaning, gardening, tutoring, deliveries). They find each other only by word of mouth: there is no quick,
trustworthy way to say "I need help here, now" or "I can work near here, today", and no way to see who is nearby.

## Solution
**Sathi Sewa** is a mobile-first website with two modes on one live OpenStreetMap map, in **English and Nepali**:

* **Looking for Help**: post a task (details, pay, photos, place) and accept one of the people who apply.
* **Apply to Help**: search nearby jobs, see details and photos, apply, and, once accepted, get **directions** to the job.

You are the dot in the middle of the map (blue / red); others show only as **approximate** areas. After a job is accepted
the helper gets a route and the poster follows the helper's live position, only between the two of them. When the work is
done the poster presses **Completed** and both people rate each other, building an average rating and "jobs done" count.

Highlights: live updates on all devices · search radius (300 m–15 km in Nepal, 300 m–5 km elsewhere) · find people by country or worldwide · per-country phone numbers · job photos · password recovery codes ·
full Nepali interface · privacy by design (approximate locations) · single-file JSON database.

## Set-up and run
Requires **Node.js 22.5+**. One runtime dependency (`libphonenumber-js`, per-country phone number rules), installed with `npm install`.

```bash
git clone https://github.com/cwouds1/ISTS_Catalyst_hackathon.git
cd ISTS_Catalyst_hackathon
cp .env.example .env      # optional
npm install
npm start
```

* Laptop: <http://localhost:3000>
* Phone on the same Wi-Fi: open the `http://<computer-ip>:3000` address printed in the terminal; it switches to `https`
  automatically (accept the one-time certificate warning), then allow location.
* Set `TEST_MODE=1` in `.env` for demos (signing up again with the same email/phone replaces the account).
* Reset all data: stop the server and delete `src/server/data/database.json` and `src/server/data/uploads/`.

## Repository structure
```
├── README.md            this file
├── documentation.pdf    full project documentation
├── LICENSE              MIT
├── .gitignore
├── package.json         Node.js version + start script
├── src/                 complete source code
│   ├── server/          Node.js server (API, auth, jobs, live updates, JSON database, migrations)
│   └── public/          the website (HTML, CSS, JavaScript, bundled Leaflet)
├── hardware/            not applicable (software-only project)
├── docs/                documentation.md, architecture.md, screenshots/, project spec
└── assets/              logo source image
```

## Documentation
[`documentation.pdf`](documentation.pdf) · [`docs/documentation.md`](docs/documentation.md) ·
[`docs/architecture.md`](docs/architecture.md) · [screenshots](docs/screenshots)

## License
MIT, see [`LICENSE`](LICENSE). Map data © OpenStreetMap contributors; Leaflet is BSD-2-Clause.
