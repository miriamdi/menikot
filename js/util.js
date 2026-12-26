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
    { key: "has_lock",        label: "דלת ננעלת" },
    { key: "sink",            label: "כיור" },
    { key: "seating",         label: "כורסה / מושב" }
  ];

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

  /** 1 → "דירוג אחד", 3 → "3 דירוגים". */
  const countText = (n, one, many) => (n === 1 ? one : n + " " + many);

  const time = iso => Date.parse(iso) || 0;

  /** Last rating, change or "I've been here" (YYYY-MM-DD), or undefined. */
  const updatedOf = p => [p.info_updated_at, p.last_used].filter(Boolean).sort().pop();
  /** The moment to sort by, in ms: updated_at is exact; without it, the latest date we have. */
  const updatedTime = p => time(p.updated_at) || Math.max(time(p.created_at), time(updatedOf(p)));
  /** Everything shown under "what visitors wrote", including the text from whoever added the place. */
  const ownTexts = p => [p.notes, p.experience, p.floor_directions].filter(Boolean);

  const DAY = 86400000;
  const relative = new Intl.RelativeTimeFormat("he", { numeric: "auto" });
  /** "היום", "אתמול", "לפני 3 ימים", "לפני חודשיים"… */
  function timeAgo(ms) {
    if (!ms) return null;
    const days = Math.max(0, Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / DAY));
    return days < 30 ? relative.format(-days, "day")
      : days < 365 ? relative.format(-Math.floor(days / 30), "month") : relative.format(-Math.floor(days / 365), "year");
  }

  /** A ranked list. rows: [{name, note, value, part (0-1, draws a bar), label (for screen readers)}]. */
  function rankList(rows, plain) {
    return el(plain ? "ul" : "ol", { class: "rank" }, rows.map(r => el("li", {}, [
      el("div", { class: "rank-line" }, [
        el("span", { class: "rank-name" }, [r.name, r.note ? el("span", { class: "rank-note", text: " · " + r.note }) : null]),
        el("span", { class: "rank-value", attrs: r.label ? { role: "img", "aria-label": r.label } : {} },
          [].concat(r.value).map(v => (typeof v === "number" ? String(v) : v)))
      ]),
      r.part ? el("div", { class: "rank-bar", attrs: { style: "width:" + r.part * 100 + "%" } }) : null
    ])));
  }

  /** icon (optional): one of the "ico-" classes in style.css. */
  const statTile = (label, value, icon) => el("div", { class: "stat-tile" }, [
    icon ? el("span", { class: "ico ico-" + icon, attrs: { "aria-hidden": "true" } }) : null,
    el("strong", { text: typeof value === "number" ? value.toLocaleString("he-IL") : value }), el("span", { text: label })]);

  /**
   * Columns, oldest on the left. points: [{label, value}]. Touching a column writes its number above the chart.
   * `summary` is what is written there the rest of the time. Up to 7 columns: each has its number and label.
   */
  function columnChart(title, points, unit, summary) {
    const few = points.length <= 7;
    const max = Math.max(...points.map(p => p.value), 0);
    const rest = summary || "סך הכול " + points.reduce((n, p) => n + p.value, 0);
    const readout = el("span", { class: "chart-readout", text: rest });
    const plot = el("div", { class: "chart-plot", attrs: { dir: "ltr", role: "img",
      "aria-label": points.map(p => p.label + ": " + p.value).join(", ") } }, points.map(p => {
      const col = el("div", { class: "chart-col" }, [
        few ? el("span", { class: "chart-value", text: p.value }) : null,
        el("div", { class: "chart-bar", attrs: { style: "--part:" + (max ? p.value / max : 0) } })]);
      const show = () => { readout.textContent = p.label + ": " + p.value + " " + unit; };
      col.addEventListener("pointerenter", show);
      col.addEventListener("pointerdown", show);
      return col;
    }));
    plot.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") readout.textContent = rest; });
    const labels = few ? points : [points[0], points[Math.floor((points.length - 1) / 2)], points[points.length - 1]];
    return el("section", { class: "chart" }, [
      el("h2", { text: title }), readout,
      few ? null : el("div", { class: "chart-max", attrs: { dir: "ltr", "aria-hidden": "true" }, text: max || "" }), plot,
      el("div", { class: "chart-axis" + (few ? " is-few" : ""), attrs: { dir: "ltr", "aria-hidden": "true" } },
        labels.map(p => el("span", { text: p.label })))
    ]);
  }

  /**
   * A line over time, oldest on the left, from zero. points: [{label, value}], at least 2.
   * Pointing at it marks the nearest point and writes its number above the chart.
   */
  function lineChart(title, points, unit, summary) {
    const max = Math.max(...points.map(p => p.value), 1), last = points.length - 1;
    const x = i => i / last * 100, y = p => 100 - p.value / max * 100;
    const svgEl = (tag, attrs) => {
      const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
      Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
      return n;
    };
    const path = points.map((p, i) => (i ? "L" : "M") + x(i) + " " + y(p)).join(" ");
    const svg = svgEl("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" });
    svg.append(svgEl("path", { class: "line-area", d: path + " L100 100 L0 100 Z" }), svgEl("path", { class: "line-path", d: path }));
    const at = i => "left:" + x(i) + "%;top:" + y(points[i]) + "%";
    const few = points.length <= 7;
    const marked = few ? points.map((p, i) => i) : [last]; // the points that show their number
    const dot = el("span", { class: "line-dot", attrs: { hidden: true } });
    const readout = el("span", { class: "chart-readout", text: summary });
    const plot = el("div", { class: "line-plot", attrs: { dir: "ltr", role: "img",
      "aria-label": points.map(p => p.label + ": " + p.value).join(", ") } }, [svg,
      ...marked.map(i => el("span", { class: "line-dot", attrs: { style: at(i) } })), dot,
      ...marked.map(i => el("span", { class: "line-value", attrs: { style: at(i) }, text: points[i].value }))]);
    const show = e => {
      const box = plot.getBoundingClientRect();
      const i = Math.min(last, Math.max(0, Math.round((e.clientX - box.left) / box.width * last)));
      dot.setAttribute("style", at(i));
      dot.hidden = false;
      readout.textContent = points[i].label + ": " + points[i].value + " " + unit;
    };
    plot.addEventListener("pointermove", show);
    plot.addEventListener("pointerdown", show);
    plot.addEventListener("pointerleave", e => {
      if (e.pointerType === "mouse") { dot.hidden = true; readout.textContent = summary; }
    });
    const labels = few ? points.map((p, i) => i) : [0, Math.floor(last / 2), last];
    return el("section", { class: "chart" }, [
      el("h2", { text: title }), readout, plot,
      el("div", { class: "line-axis", attrs: { dir: "ltr", "aria-hidden": "true" } },
        labels.map(i => el("span", { text: points[i].label, attrs: { style: "left:" + x(i) + "%" } })))
    ]);
  }

  window.M = { el, normalize, distanceKm, formatDistance, formatDate, UNKNOWN, AMENITIES, isValidCoord,
               SEATING, CLEAN, hearts, ratingOf, countText,
               updatedOf, updatedTime, ownTexts, timeAgo, rankList, statTile, columnChart, lineChart };
})();
