// Data access for the public site. Uses only the PUBLIC anon key; the database's
// Row Level Security decides what that key may see (approved places only).
(function () {
  "use strict";
  const C = window.MENIKOT_CONFIG;

  const PUBLIC_COLUMNS = [
    "id", "name", "city", "address", "floor_directions", "opening_hours", "notes",
    "lat", "lng", "changing_table", "private_space", "accessible", "fathers_welcome",
    "sink", "seating", "last_verified"
  ].join(",");

  function hasSupabase() {
    return Boolean(C.SUPABASE_URL && C.SUPABASE_ANON_KEY);
  }

  async function fetchWithTimeout(url, opts, ms) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      return await fetch(url, Object.assign({}, opts, { signal: ctrl.signal }));
    } finally {
      clearTimeout(t);
    }
  }

  async function fromSupabase() {
    const url = C.SUPABASE_URL.replace(/\/$/, "") +
      "/rest/v1/places?select=" + PUBLIC_COLUMNS + "&status=eq.approved&order=city.asc,name.asc";
    const res = await fetchWithTimeout(url, {
      headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: "Bearer " + C.SUPABASE_ANON_KEY }
    }, 8000);
    if (!res.ok) throw new Error("Supabase HTTP " + res.status);
    return res.json();
  }

  async function fromFallback() {
    const res = await fetchWithTimeout(C.FALLBACK_DATA, { cache: "no-cache" }, 8000);
    if (!res.ok) throw new Error("Fallback HTTP " + res.status);
    return res.json();
  }

  /**
   * Returns { places, source: "live"|"fallback", isSample, exportedAt }.
   * Throws only if both the database and the fallback file fail.
   */
  async function loadPlaces() {
    if (hasSupabase()) {
      try {
        const rows = await fromSupabase();
        return { places: rows, source: "live", isSample: false };
      } catch (e) {
        console.warn("Database unavailable, using saved copy:", e);
      }
    }
    const data = await fromFallback();
    return {
      places: Array.isArray(data.places) ? data.places : [],
      source: hasSupabase() ? "fallback" : "file",
      isSample: data.is_sample === true,
      exportedAt: data.exported_at || null
    };
  }

  window.MDB = { loadPlaces, hasSupabase };
})();
