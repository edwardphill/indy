# Indy

Where the gold went down: 109,445 wreck and obstruction records (UK Hydrographic Office worldwide + NOAA AWOIS for US coasts) on a seabed chart, 35 treasure leads picked out, and a working-notes page for every wreck where people can sign in with a name, post notes, mark notes useful and say they're working a site.

Same stack as the Anglers Club: static pages in `public/`, Vercel serverless functions in `api/`, Supabase Postgres. Tables are prefixed `indy_`, so it can share the Anglers Club database or use its own.

## Deploy (Vercel + Supabase)

1. Push this folder to a GitHub repo (e.g. `edwardphill/indy`) and import it in Vercel. Framework: none. Output directory: `public`.
2. In the Vercel project, Storage → add Supabase (or paste a Postgres URL as `POSTGRES_URL`). Use the pooled, transaction-mode URL. Tables are created on first request.
3. Deploy. The map is at `/`, a wreck's notes page at `/wreck/3465` (UKHO ids) or `/wreck/US-2879` (NOAA ids).
4. Optional: open `/api/auth` after saving your name on the site, copy your user `id`, and set it in the `ADMIN_IDS` env var (comma-separated) so you get hide and delete buttons on every note.

No build step. `npm install` only pulls `postgres` for the functions.

## Run locally

```
PG="-h localhost -U postgres indy_test" PGPASSWORD=… node tests/dev-server.mjs 3000   # local Postgres through psql
# or
POSTGRES_URL=postgres://… node tests/dev-server.mjs 3000
```

Tests (need a local Postgres database): `PG="-h localhost -U postgres indy_test" npm test`

## How sign-in works

No passwords. The first time someone posts, they type a name; the server gives that device a session token (localStorage `indy-auth`). They can change the name or sign out. Rate limits on names, notes and likes; a hidden "website" field catches bots. Reports go to `indy_reports`; admins (ADMIN_IDS) can hide, unhide or delete.

## API

- `GET /api/auth` · `POST /api/auth {type: guest|rename|signout, name}`
- `GET /api/notes?wreck=ID` · `?op=recent` · `?op=counts`
- `POST /api/notes {op: note|like|work|remove|report|mod, …}` (see `api/notes.js` header)

## Chart layers (all free, none for navigation)

| Layer | Source |
|---|---|
| EMODnet seabed (base) | tiles.emodnet-bathymetry.eu, public domain; ~100 m around Europe, GEBCO elsewhere |
| OpenStreetMap (base) | tile.openstreetmap.org, ODbL |
| OpenSeaMap sea marks | tiles.openseamap.org, ODbL; from zoom 7 |
| NOAA charts (US) | gis.charttools.noaa.gov, official US charts, weekly updates; from zoom 6 |

## Files

- `public/index.html` – the map (Leaflet + canvas point layer + filters + leads + recent notes)
- `public/wreck.html` – one wreck: record, mini chart, notes, who is working it (served at `/wreck/:id`)
- `public/indy.js` – shared sign-in helper · `public/logo.svg` – the logo
- `public/wrecks.json` – `[lat, lon, era, isWreck, name, year, type, id, isNOAA, role, cargoMask, cargoText]` per record
- `public/leads.json` – hand-checked treasure leads · `public/d/*.json` – full record text, sharded by CRC32(id) % 128
- `public/lib/` – Leaflet 1.9.4 (BSD-2)

Data: UKHO Wrecks and Obstructions (OGL v3); NOAA AWOIS 2013 snapshot (public domain).
