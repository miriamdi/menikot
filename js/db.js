// Data access for the public site. Uses only the PUBLIC anon key; the database's
// Row Level Security decides what that key may see (approved places only).
(function () {
  "use strict";
  const C = window.MENIKOT_CONFIG;

  const PUBLIC_COLUMNS = [
    "id", "name", "city", "address", "floor_directions", "notes",
    "lat", "lng", "changing_table", "private_space", "accessible",
    "sink", "seating",
    "has_lock", "needs_key", "seating_type", "cleanliness", "rating", "photos", "last_used", "visit_count",
    "experience", "rating_avg", "rating_count", "info_updated_at",
    "created_at", "view_count", "updated_at"
  ].join(",");

  /**
   * Read places (`rest` = the rest of the query). updated_at comes from 008_exact_update_time.sql;
   * until that has been run the database refuses the column, so ask again without it.
   */
  async function readPlaces(rest) {
    const ask = columns => fetchWithTimeout(
      base() + "/rest/v1/places?select=" + columns + rest, { headers: authHeaders() }, 8000);
    let res = await ask(PUBLIC_COLUMNS);
    if ([400, 401, 403].includes(res.status)) res = await ask(PUBLIC_COLUMNS.replace(",updated_at", ""));
    if (!res.ok) throw new Error("Supabase HTTP " + res.status);
    return res.json();
  }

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

  const fromSupabase = () => readPlaces("&status=eq.approved&order=city.asc,name.asc");

  async function fromFallback() {
    const res = await fetchWithTimeout(C.FALLBACK_DATA, { cache: "no-cache" }, 8000);
    if (!res.ok) throw new Error("Fallback HTTP " + res.status);
    return res.json();
  }

  /**
   * Returns { places, source: "live"|"fallback", isSample, exportedAt }.
   * Throws only if both the database and the fallback file fail.
   */
  let early = null; // the request started below, before the rest of the page is ready
  function loadPlaces() {
    const started = early;
    early = null;
    return started || fetchPlaces();
  }
  async function fetchPlaces() {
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

  /** Count one view of a place. Returns the new total, or null. */
  async function addView(id) {
    const res = await fetchWithTimeout(base() + "/rest/v1/rpc/add_view", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ p_id: id })
    }, 8000);
    if (!res.ok) throw new Error("View HTTP " + res.status);
    return res.json();
  }

  /** Count one opening of the site: first today in this browser? first ever? on a phone? */
  async function countVisit(first, isNew, phone) {
    const res = await fetchWithTimeout(base() + "/rest/v1/rpc/count_visit", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ p_first: first, p_new: isNew, p_phone: phone })
    }, 8000);
    if (!res.ok) throw new Error("Visit count HTTP " + res.status);
  }

  /**
   * Rate a place and/or change its details. `report` keys are column names
   * (rating, comment, needs_key...); leave out whatever wasn't answered.
   * Returns the saved date, or null if the place isn't public.
   */
  async function reportPlace(id, report) {
    const body = { p_id: id };
    for (const [k, v] of Object.entries(report)) body["p_" + k] = v;
    const res = await fetchWithTimeout(base() + "/rest/v1/rpc/report_place", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body)
    }, 15000);
    if (!res.ok) throw new Error("Report HTTP " + res.status + " " + (await res.text()).slice(0, 300));
    return res.json();
  }

  /** Add uploaded photos to a place; they wait for approval. Returns how many, or null if the place isn't public. */
  async function addPlacePhotos(id, paths) {
    const res = await fetchWithTimeout(base() + "/rest/v1/rpc/add_place_photos", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ p_id: id, p_paths: paths })
    }, 15000);
    if (!res.ok) throw new Error("Photos HTTP " + res.status + " " + (await res.text()).slice(0, 300));
    return res.json();
  }

  async function getRows(query) {
    const res = await fetchWithTimeout(base() + "/rest/v1/" + query, { headers: authHeaders() }, 8000);
    if (!res.ok) throw new Error("Read HTTP " + res.status);
    return res.json();
  }

  /** Fresh copy of one place, or null. */
  async function loadPlace(id) {
    const rows = await readPlaces("&id=eq." + encodeURIComponent(id));
    return rows[0] || null;
  }

  /** Latest approved comments for a place: [{ created_at, rating, comment }]. */
  function loadComments(id) {
    return getRows("place_reports?select=created_at,rating,comment&comment_status=eq.approved&comment=not.is.null" +
      "&order=created_at.desc&limit=10&place_id=eq." + encodeURIComponent(id));
  }

  /**
   * Every rating of a place, newest first: [{ created_at, rating, comment }]; comment only if approved.
   * Until 011_place_ratings.sql has been run, only the ratings that came with an approved comment.
   */
  async function loadRatings(id) {
    const res = await fetchWithTimeout(base() + "/rest/v1/rpc/place_ratings", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ p_id: id })
    }, 8000);
    if (res.ok) return res.json();
    if (res.status !== 404) throw new Error("Ratings HTTP " + res.status);
    return getRows("place_reports?select=created_at,rating,comment&comment_status=eq.approved&rating=not.is.null" +
      "&order=created_at.desc&place_id=eq." + encodeURIComponent(id));
  }

  /** All approved comments: Map of place id -> their texts. */
  async function loadAllComments() {
    const texts = new Map(), page = 1000; // the API returns at most 1000 rows at a time
    for (let offset = 0; ; offset += page) {
      const rows = await getRows("place_reports?select=place_id,comment&comment_status=eq.approved&comment=not.is.null" +
        "&order=id.asc&limit=" + page + "&offset=" + offset);
      rows.forEach(r => texts.set(r.place_id, (texts.get(r.place_id) || []).concat(r.comment)));
      if (rows.length < page) return texts;
    }
  }

  if (document.currentScript && "early" in document.currentScript.dataset) {
    early = fetchPlaces();
    early.catch(() => {}); // whoever calls loadPlaces() handles it
  }

  window.MDB = { loadPlaces, loadPlace, loadComments, loadRatings, loadAllComments, hasSupabase, uploadPhoto, photoUrl, submitPlace, markVisited, addView, countVisit, reportPlace, addPlacePhotos };
})();
