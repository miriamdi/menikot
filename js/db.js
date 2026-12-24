// Data access for the public site. Uses only the PUBLIC anon key; the database's
// Row Level Security decides what that key may see (approved places only).
(function () {
  "use strict";
  const C = window.MENIKOT_CONFIG;

  const PUBLIC_COLUMNS = [
    "id", "name", "city", "address", "floor_directions", "opening_hours", "notes",
    "lat", "lng", "changing_table", "private_space", "accessible", "fathers_welcome",
    "sink", "seating", "last_verified",
    "has_lock", "needs_key", "seating_type", "cleanliness", "rating", "photos", "last_used", "visit_count"
  ].join(",");

  const PHOTO_BUCKET = "place-photos";
  const PHOTO_PATH = /^uploads\/[0-9a-f-]{36}\.jpg$/;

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

  function base() { return C.SUPABASE_URL.replace(/\/$/, ""); }
  function authHeaders(extra) {
    return Object.assign({ apikey: C.SUPABASE_ANON_KEY, Authorization: "Bearer " + C.SUPABASE_ANON_KEY }, extra || {});
  }

  /** Upload one JPEG Blob. Returns its storage path (uploads/<uuid>.jpg). */
  async function uploadPhoto(blob) {
    const path = "uploads/" + crypto.randomUUID() + ".jpg";
    const res = await fetchWithTimeout(base() + "/storage/v1/object/" + PHOTO_BUCKET + "/" + path, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "image/jpeg", "x-upsert": "false" }),
      body: blob
    }, 60000);
    if (!res.ok) throw new Error("Photo upload HTTP " + res.status);
    return path;
  }

  /** Public URL for a stored photo path, or null if the path isn't one we generate. */
  function photoUrl(path) {
    if (!hasSupabase() || typeof path !== "string" || !PHOTO_PATH.test(path)) return null;
    return base() + "/storage/v1/object/public/" + PHOTO_BUCKET + "/" + path;
  }

  /** Suggest a new place. The database always saves it as "pending". */
  async function submitPlace(place) {
    const res = await fetchWithTimeout(base() + "/rest/v1/places", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
      body: JSON.stringify(place)
    }, 15000);
    if (!res.ok) throw new Error("Submit HTTP " + res.status + " " + (await res.text()).slice(0, 300));
  }

  /** "I've been here": sets last_used to today. Returns the new date (YYYY-MM-DD) or null. */
  async function markVisited(id) {
    const res = await fetchWithTimeout(base() + "/rest/v1/rpc/mark_visited", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ p_id: id })
    }, 10000);
    if (!res.ok) throw new Error("Visit HTTP " + res.status);
    return res.json();
  }

  window.MDB = { loadPlaces, hasSupabase, uploadPhoto, photoUrl, submitPlace, markVisited };
})();
