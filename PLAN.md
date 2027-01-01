# thatoneplace — Project Plan

> **Status:** M0 (scaffold), M1 (check-in/list), M2 (map), M3a (export/import, CSV import with batches), search, tags, local-first place search, pin-drop manual add, share-app button, README/LICENSE/welcome are done. M3b Swarm/Foursquare importer is built (first phone import still to be confirmed). **Next:** M5 photo polish, M6 sharing, M7 backup/sync. Details below are the original plan.

A private, personal place-history app. "What was that place we went to in this neighborhood?" — answered from your own data, which you own and can export at any time.

## Principles (non-negotiable)

1. **You own your data.** Everything lives in an open, documented format that can be exported in one tap and re-imported. If the project vanishes, the data doesn't.
2. **No social/gamification.** No friend graph, feed, coins, mayors, streaks, badges, leaderboards. Ever.
3. **Cheap to run, easy to maintain.** No monetization, no paid APIs required, minimal moving parts. Prefer static hosting + the browser's own storage.
4. **Works on a phone.** Installable PWA (add to home screen); offline-capable since you're often traveling.
5. **Shareable by forking.** Anyone can deploy their own copy (or just open the hosted one) and their data stays on their device/storage.

## Recommended architecture

**Local-first PWA, no required backend.**

| Concern | Choice | Why |
|---|---|---|
| App | TypeScript + Svelte or React + Vite, PWA (service worker) | One codebase for phone + desktop; no app-store dependency |
| Storage | IndexedDB (via Dexie) for records; photos as Blobs | Data on device, works offline |
| Map | MapLibre GL JS + OpenStreetMap-based tiles (Protomaps PMTiles or a free tier) | No Google/Mapbox lock-in or billing |
| Place search | Photon / Nominatim (OSM) for geocoding + Overpass for nearby POIs | Free, no key. Pluggable provider interface so Foursquare Places API / others can be added |
| Hosting | Static (GitHub Pages / Cloudflare Pages / Netlify) | Free, near-zero maintenance |
| Backup/sync | Phase 2+: export file → user's cloud folder; optional sync to user-owned storage (see M7) | Avoids running a server |

Rejected for now: native iOS/Android (heavy maintenance), hosted multi-user DB (creates the "data evaporates" problem and an ops burden).

## Data model (the contract — keep stable, version it)

```
Place   { id, name, lat, lng, address?, neighborhood?, city?, country?, category, externalIds{osm?,fsq?}, createdAt }
Visit   { id, placeId, visitedAt (ISO, with tz), note?, companions[]?, photoIds[], rating?, source ("app"|"swarm-import"), createdAt }
Photo   { id, visitId, blob/filename, width, height, takenAt? }
Category: restaurant | cafe | bar_club | hotel | museum | attraction | shop | other  (+ free-form subcategory)
```
- A **Place** is reusable; a **Visit** is one check-in. Re-visits attach to the same Place.
- Export format: a zip containing `data.json` (with `schemaVersion`), `photos/`, plus `visits.geojson` and `visits.csv` for portability. Write a short `FORMAT.md` documenting it.

## Milestones (each independently testable)

### M0 — Scaffold
Repo, Vite + TS, PWA manifest + service worker, deploys to static host, CI (lint + tests), README. Phone-installable "hello world".
**Test:** install on your phone from the deployed URL; works in airplane mode.

### M1 — Check in & list
- "Check in": get current location → search nearby places (OSM) → pick one (or add manually / search by name) → optional note, companions, photos, category → save.
- Chronological list (newest first), tap for detail, edit, delete.
- Backdating: add a visit for a past date/place.
**Test:** do 3 real check-ins at lunch; kill the app; data persists.

### M2 — Map view
- MapLibre map with pins, color/icon by category, cluster at low zoom.
- Tap pin → place card with all visits and dates. Filter by category and date range.
- List ⇄ map toggle; "fit to my results".
**Test:** pins match list; works offline for previously viewed areas (basic tile caching).

### M3 — Export / import (build this early — it's the safety net)
- One-tap full export (zip format above) and re-import (merge, dedupe by id).
- **Swarm/Foursquare import**: parse the official Foursquare data export (`checkins*.json`, photos) → Places + Visits, preserving original timestamps/timezones, venue name, lat/lng, category mapping, and shout/notes. Dry-run preview with counts, then confirm.
- Idempotent re-import (no duplicates).
**Test:** request your Foursquare data download now (it takes days) and use it as the real test set — likely thousands of check-ins.

> **Action for you now:** Request your data export in Foursquare/Swarm settings ("Download my data" / privacy settings) so it's in hand by M3. Do this regardless of whether you build anything.

### M4 — Recall features (the point of the app)
- **Search**: by name, note, companion, city, neighborhood, category (full-text, local).
- **Neighborhood recall**: "Near here" — places I've been within N meters of my current location or a tapped map point; sorted by last visit.
- **Time-since**: "6 years since you were last in Tribeca." Needs neighborhood/city grouping: derive from reverse-geocoding (cache results on the Place). Home screen card + per-area stats.
- Per-place stats: first visit, last visit, visit count.
- Gentle "on this day" view (optional, off by default).
**Test:** pick 5 real "what was that place near X?" questions and answer them in under 30 seconds each.

### M5 — Photos & notes polish
- Camera/library picker, client-side resize/compress (keep originals optional), thumbnails, gallery per place.
- Reuse EXIF date/GPS to suggest backdating/place.
- Storage-usage readout and "persist storage" request so the browser doesn't evict data.

### M6 — Sharing (optional, opt-in)
- Per-visit/place visibility flag: private (default) | public.
- "Publish" generates a **static site/page** from public items (map + list + photos) into a folder/zip or pushes to the user's own GitHub Pages — no central server, no accounts.
- Shareable read-only link to a single place or list.
**Test:** publish 3 public places; open on a different device logged out.

### M7 — Durable backup & multi-device (optional)
Pick one after living with the app:
- (a) Scheduled export reminders + save to iCloud/Drive/Dropbox via share sheet / File System Access API; or
- (b) Sync via user-owned storage (WebDAV / S3-compatible / Dropbox) with simple last-write-wins per record; or
- (c) Optional self-hosted tiny server (single binary + SQLite) implementing the same data model.
Start with (a); it's 80% of the safety for 5% of the complexity.

### M8 — Nice-to-haves (backlog, no order)
Lists/tags ("want to go"), trips grouping, year-in-review stats (private), import from Google Maps Timeline / photos library, dark mode, i18n, multiple map styles, bulk edit/merge duplicate places.

## Explicit non-goals
Friends, feeds, comments, likes, badges/coins/mayors, ads, analytics/telemetry, accounts/passwords, any monetization.

## Open decisions for Mike (defaults chosen; change if you disagree)
1. **iPhone or Android?** Assumed iPhone — note iOS PWAs have storage-eviction and limited background behavior; mitigated by M3 export + M7(a). If a PWA proves too limiting, the data model/export carries over to a native app (e.g., SwiftUI) later.
2. **Framework**: Svelte (smaller, simpler) vs React (more familiar to contributors). Default: Svelte.
3. **Place data source**: OSM (free, patchier on restaurant coverage) vs Foursquare Places API (better POIs, free tier, needs an API key). Default: OSM behind a provider interface; add Foursquare as an optional user-supplied key.
4. **Open-source license**: suggest MIT or AGPL (AGPL discourages closed commercial forks). Default: MIT.
5. **Name/branding**: "thatoneplace" used as working name.

## Handing off to Claude Code
For each milestone, start a session with: "Read PLAN.md and FORMAT.md. Implement milestone Mx only. Write tests for data logic. Don't start the next milestone." Keep `CLAUDE.md` short: stack, commands (dev/test/build), the data-model contract, and the non-goals list above.
