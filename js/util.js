// Shared helpers. SECURITY: all data is inserted with textContent via el(),
// never with innerHTML, so user-submitted text can't inject HTML/scripts.
(function () {
  "use strict";

  /** Create an element. props: {class, text, attrs:{}}; children: nodes or strings. */
  function el(tag, props, children) {
    const node = document.createElement(tag);
    props = props || {};
    if (props.class) node.className = props.class;
    if (props.text != null) node.textContent = String(props.text);
    if (props.attrs) {
      for (const [k, v] of Object.entries(props.attrs)) {
        if (v != null && v !== false) node.setAttribute(k, v === true ? "" : String(v));
      }
    }
    (children || []).forEach(c => {
      if (c == null) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  /** Normalise Hebrew/English text for searching: drop niqqud, punctuation, case. */
  function normalize(s) {
    return String(s || "")
      .normalize("NFKD")
      .replace(/[֑-ׇ]/g, "")            // niqqud & cantillation
      .replace(/[״"׳'`\-–—_.,()]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  /** Distance in km (haversine). */
  function distanceKm(a, b) {
    const R = 6371, toRad = d => d * Math.PI / 180;
    const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function formatDistance(km) {
    if (km < 1) return Math.round(km * 1000 / 10) * 10 + " מ׳";
    return (km < 10 ? km.toFixed(1) : Math.round(km)) + " ק״מ";
  }

  function formatDate(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d)) return null;
    return d.toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "numeric" });
  }

  const UNKNOWN = "לא ידוע";

  // Yes/no/unknown features. `filter: true` = offered as a filter chip.
  const AMENITIES = [
    { key: "changing_table",  label: "שידת החתלה",     filter: true },
    { key: "private_space",   label: "חדר פרטי",       filter: true },
    { key: "accessible",      label: "נגיש",           filter: true },
    { key: "fathers_welcome", label: "מתאים גם לאבות", filter: true },
    { key: "has_lock",        label: "דלת ננעלת" },
    { key: "sink",            label: "כיור" },
    { key: "seating",         label: "כורסה / מושב" }
  ];

  /** true → "יש", false → "אין", anything else → "לא ידוע" (never "no"). */
  function triState(v) {
    if (v === true) return { cls: "v-yes", icon: "✓", text: "יש" };
    if (v === false) return { cls: "v-no", icon: "✕", text: "אין" };
    return { cls: "v-unknown", icon: "?", text: UNKNOWN };
  }

  function isValidCoord(lat, lng) {
    return Number.isFinite(lat) && Number.isFinite(lng) &&
      lat >= 29 && lat <= 33.5 && lng >= 34 && lng <= 36;
  }

  const SEATING = { couch: "ספה", armchair: "כורסה", chair: "כיסא", none: "אין מושב" };
  const CLEAN = { 3: "נקי", 2: "ככה ככה", 1: "לא נקי" };

  /** "♥♥♥♡♡" for 1–5, or null. */
  function hearts(n) {
    n = Number(n);
    if (!Number.isInteger(n) || n < 1 || n > 5) return null;
    return "♥".repeat(n) + "♡".repeat(5 - n);
  }

  /** The rating to show: the average of all ratings, or the one given when the place was added. */
  function ratingOf(p) {
    const avg = Number(p.rating_avg) || Number(p.rating) || null;
    const count = Number(p.rating_count) || (avg ? 1 : 0);
    return { hearts: avg ? hearts(Math.round(avg)) : null, avg, count };
  }

  window.M = { el, normalize, distanceKm, formatDistance, formatDate, UNKNOWN, AMENITIES, triState, isValidCoord,
               SEATING, CLEAN, hearts, ratingOf };
})();
