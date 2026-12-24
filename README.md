# מניקות – מפת חדרי ההנקה של ישראל

A mobile-first, Hebrew (RTL) map of breastfeeding rooms in Israel.
Plain HTML/CSS/JavaScript – no build step.

> **Stage 1:** all places in `data/places.json` are **fake sample data**.
> They are removed in stage 5.

## Files

| Path | What it is |
|---|---|
| `index.html` | The public map and list page |
| `css/style.css` | All styles |
| `js/config.js` | **The only settings file**: site address, Supabase URL and *public* key |
| `js/util.js` | Small helpers (safe text insertion, search, distances) |
| `js/db.js` | Loads places from the database, or from the saved copy if it's down |
| `js/app.js` | Map, list, search, filters, "near me", place details |
| `data/places.json` | Saved copy of approved places (fallback) |
| `assets/` | Logo, icons, social-sharing image |
| `vendor/` | Copies of Leaflet 1.9.4 and Leaflet.markercluster 1.5.3 (with their licences) |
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

## Changing the site address

1. Open `js/config.js` and change `SITE_URL`.
2. In the terminal run `python scripts/apply_site_url.py`.

## Privacy & security notes

- "Near me" asks for location only when tapped; it's used in the browser to sort
  the list and is never saved or sent anywhere.
- All text from the data is inserted as plain text (never as HTML).
- A Content-Security-Policy only allows scripts from this site itself.
- Only the Supabase **public anon key** may ever appear in this repo.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
Map library: [Leaflet](https://leafletjs.com) (BSD-2), clustering:
[Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) (MIT).
