# מניקות – מפת חדרי ההנקה של ישראל

A mobile-first, Hebrew (RTL) map of breastfeeding rooms in Israel.
Plain HTML/CSS/JavaScript – no build step.

## Files

| Path | What it is |
|---|---|
| `index.html` | The public map and list page |
| `css/style.css` | All styles |
| `js/config.js` | **The only settings file**: site address, Supabase URL and *public* key |
| `js/util.js` | Small helpers (safe text insertion, search, distances) |
| `js/db.js` | Loads places from the database, or from the saved copy if it's down |
| `js/app.js` | Map, list, search, filters, sorting, "near me", place details |
| `js/addplace.js` | "Add a place" form (new places wait for approval) |
| `js/photos.js` | Choosing, shrinking and uploading photos (used by both forms) |
| `stats.html`, `js/stats.js` | Public statistics page (only what the map already shows), linked from the about page |
| `js/report.js` | "Rate / something changed" form for existing places |
| `supabase/*.sql` | Database setup; run in order: `setup.sql`, then `002` to `010` (`006` explains the two private settings: admin email and Resend key) |
| `admin.html`, `js/admin.js`, `js/admin-stats.js`, `css/admin.css` | Admin page: log in by email link, then edit, publish or delete submissions, and see visitor statistics |
| `data/places.json` | Saved copy of approved places (fallback) |
| `assets/` | Logo, icons, social-sharing image |
| `vendor/` | Copies of Leaflet 1.9.4 and Leaflet.markercluster 1.5.3 (with their licences) |
| `scripts/stamp_versions.py` | **Run before every commit that changes `css/` or `js/`**, so browsers load the new files instead of saved old ones |
| `scripts/apply_site_url.py` | Copies `SITE_URL` from `js/config.js` into the sharing tags |
| `private/` | Your raw lists. **Ignored by git – never uploaded.** |

## Testing on your computer

The page loads data files, so it must be opened through a small local web server
(double-clicking `index.html` will not work).

1. In VS Code: menu **Terminal → New Terminal**.
2. Type `python -m http.server 8000` and press **Enter**. Leave it running.
3. In your browser open **http://localhost:8000**
4. To see it at phone size: press **F12**, then click the phone/tablet icon
   at the top-left of the panel that opens (or press **Ctrl+Shift+M**).
   Choose e.g. "iPhone 12 Pro" from the list at the top.
5. To stop the server: click in the terminal and press **Ctrl+C**.

## Approving what visitors send

In Supabase → **Table Editor**:

- New places: `places` → set `status` to `approved` (it needs `lat` and `lng` to appear on the map).
- Comments: `place_reports` → set `comment_status` to `approved`.
- Photos for existing places: approve them on `admin.html` → תמונות.
- Ratings and yes/no changes go live immediately. Each one is a dated row in
  `place_reports`; its `changes` column keeps the old value, in case you want to undo it.

## Changing the site address

1. Open `js/config.js` and change `SITE_URL`.
2. In the terminal run `python scripts/apply_site_url.py`.

## Privacy & security notes

- "Near me" asks for location only when tapped; it's used in the browser to sort
  the list and is never saved or sent anywhere.
- Visits are counted only as totals per hour (`supabase/010_site_stats.sql`), only on the
  `SITE_URL` address, and never from the admin's own browser.
- All text from the data is inserted as plain text (never as HTML).
- A Content-Security-Policy only allows scripts from this site itself.
- Only the Supabase **public anon key** may ever appear in this repo.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
Map library: [Leaflet](https://leafletjs.com) (BSD-2), clustering:
[Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) (MIT).
