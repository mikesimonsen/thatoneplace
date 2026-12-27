# thatoneplace

A private history of the places you've been. Restaurants, hotels, museums, bars, parks: when you went, who you were with, what you liked, and a photo. Answer "what was that place we went to in this neighborhood?" years later.

No accounts, no feed, no friends list, no coins or badges, no ads, no tracking. **Your data lives on your own phone** and you can export all of it at any time in an open format. It's built so it keeps working even if nobody maintains it.

## Use it

Open the app link you were sent, then install it:

- **iPhone:** open the link in **Safari**, tap Share, then **Add to Home Screen**.
- **Android:** open the link in **Chrome**, tap the ⋮ menu, then **Install app**.

Then always open it from the home-screen icon. (On iPhone, Safari and the installed app keep *separate* storage, so use only the installed one.)

What it does:

- **Check in** at a place: search nearby, search by name (partial names are fine), or add a place yourself by dropping a pin on a map. Add notes, companions, cuisine/diet tags, photos. You can backdate.
- **List** and **Map** views, with type and year filters on the map.
- **Search** (⌕) with vague clues: "dinner with Dana in summer 2018", "that vegetarian place in Lisbon".
- **Import** a CSV of places and dates, or a backup. **Export** everything (⚙︎).
- Works offline, except looking up places and map areas you haven't viewed.

## Your data and privacy

- Everything is stored in your browser's local database (IndexedDB) on your device. There is no server and nothing is uploaded to the developers.
- **Back up regularly** (⚙︎ → Export everything) and save the file somewhere safe, like iCloud Drive. Browsers can clear local data if storage runs low, and if you lose or reset your phone, the backup is how you get it back. To switch phones, export on the old one and import on the new one.
- The app uses free community services, and these see what you search for:
  - **Map tiles:** OpenFreeMap (tiles.openfreemap.org), requested for the area you view.
  - **Place and address search:** Photon (photon.komoot.io) and Overpass (overpass-api.de), both based on OpenStreetMap. They receive your search text and approximate location. The app also asks Photon for the city and neighborhood of places you save.
  - **Optional: Foursquare.** If you paste your own Foursquare Places API key in ⚙︎ → Data, place searches and CSV imports use Foursquare first, and your search text and approximate location go to Foursquare too. The key is stored only on your device and is never part of an export.
  - **Backup geocoder:** if Photon is unreachable, the CSV import falls back to OpenStreetMap's Nominatim.
  - Nothing is sent to any other service. There is no analytics.
- OpenStreetMap coverage of restaurants and shops varies by region. If a place isn't found, add it yourself with the map picker.

## Export format

The export is a zip with `data.json` (everything, versioned), your photos, `visits.csv` and `visits.geojson`, plus a `FORMAT.md` describing the fields. The data types are defined in `src/lib/types.ts`.

## Run your own copy

You can use the hosted app, or run an independent copy that doesn't depend on anyone else:

1. Fork this repo on GitHub.
2. In your fork: **Settings → Pages → Source: GitHub Actions**.
3. Push to `main` (or run the "Deploy" workflow). Your copy appears at `https://<your-username>.github.io/<repo-name>/`.

The app is static files only; any static host works (`npm run build` produces `dist/`).

## Develop

    npm install
    npm run dev          # local dev server (add `-- --host` to test on your phone over Wi-Fi)
    npm run check        # type-check
    npm test             # unit tests
    npm run build        # production build in dist/

Stack: Svelte 5, TypeScript, Vite, `vite-plugin-pwa`, Dexie (IndexedDB), MapLibre GL. See `PLAN.md` for the roadmap and `CLAUDE.md` for project conventions.

## License

MIT. See `LICENSE`.

## Optional usage counter and feedback form (for whoever hosts a copy)

Both are off unless you set them, so forks of this app report nothing to anyone.

- **Usage counter:** set the repo variable `COUNTER_URL` (Settings, Secrets and variables, Actions, Variables) to a counter address that counts image hits, for example a GoatCounter `https://YOURCODE.goatcounter.com/count`. Then the welcome screen and ⚙︎ show a "Share app usage counts" checkbox, **off by default**. The app sends only the event name (`checkin` or `manual_add`): no place, location, date, note or ID. The counter service itself records basic browser info and country from the request, per its settings.
- **Feedback form:** set `FEEDBACK_URL` to a form service endpoint that accepts a JSON POST (for example a Formspree form). Without it, ⚙︎ → Send feedback opens a pre-filled public GitHub issue instead.
