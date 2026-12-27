// מניקות – public statistics page. Uses only what the map already shows about each place.
(function () {
  "use strict";
  const { el, isValidCoord, formatDate, ratingOf, updatedTime, ownTexts, rankList, statTile, lineChart } = window.M;
  const $ = id => document.getElementById(id);
  const TOP = 5;

  // Regions from north to south, by the position on the map: the first rule that fits decides.
  // Rough lines, checked against the big cities.
  const REGIONS = [
    ["חיפה וחוף הכרמל", (lat, lng) => lat >= 32.5 && lat < 32.9 && lng < (lat >= 32.68 ? 35.14 : 35)],
    ["הצפון", (lat, lng) => lat >= 32.5 || (lat >= 32.38 && lng >= 35.35)],
    ["השרון", (lat, lng) => lat >= 32.14 && lng < 35.05],
    ["גוש דן", (lat, lng) => lat >= 31.94 && lat < 32.14 && lng < (lat >= 32.02 ? 35 : 34.85)],
    ["ירושלים והסביבה", (lat, lng) => lat >= 31.63 && lng < 35.28 && (lng >= 35.1 ? lat < 31.9 : lng >= 34.93 && lat < 31.86)],
    ["הדרום", (lat, lng) => lat < 31.63 || (lat < 31.84 && lng < 34.765)],
    ["השפלה ומודיעין", (lat, lng) => lat < 32.02 && lng < 35.1],
    ["אזור אחר", () => true]
  ];
  const ORDER = ["הצפון", "חיפה וחוף הכרמל", "השרון", "גוש דן", "השפלה ומודיעין", "ירושלים והסביבה", "הדרום", "אזור אחר"];
  const regionOf = p => REGIONS.find(r => r[1](Number(p.lat), Number(p.lng)))[0];

  function regionRows(places) {
    const counts = new Map(ORDER.map(name => [name, 0]));
    places.forEach(p => counts.set(regionOf(p), counts.get(regionOf(p)) + 1));
    const max = Math.max(...counts.values());
    return [...counts].filter(([name, n]) => n || name !== "אזור אחר").map(([name, n]) =>
      ({ name, value: n + " (" + Math.round(n / places.length * 100) + "%)", part: n / max }));
  }

  /** How many places there were at the end of each day; per week or month once the map is older. Starts from zero, before the first place. */
  function growth(places) {
    const added = places.map(p => Date.parse(p.created_at)).filter(Boolean).sort((a, b) => a - b);
    if (!added.length) return null;
    const first = new Date(added[0]), now = new Date(), points = [];
    const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(first).setHours(0, 0, 0, 0)) / 86400000);
    const total = end => added.filter(t => t < end).length;
    if (days <= 210) {
      const step = days <= 30 ? 1 : 7;
      for (let back = (Math.floor(days / step) + 1) * step; back >= 0; back -= step) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
        points.push({ label: d.getDate() + "." + (d.getMonth() + 1), value: total(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) });
      }
    } else {
      for (let d = new Date(first.getFullYear(), first.getMonth() - 1, 1); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
        points.push({ label: (d.getMonth() + 1) + "." + d.getFullYear(), value: total(new Date(d.getFullYear(), d.getMonth() + 1, 1)) });
      }
    }
    return lineChart("צמיחה", points, "מספר חדרי ההנקה במפה");
  }

  /** A place in a list: pressing it opens its card on the map page (openLinked in app.js). */
  const row = p => ({ name: p.name, note: p.city, href: "index.html#place=" + encodeURIComponent(p.id) });

  /** Make a section a card: an icon by the title, and rose or olive ("green") for its bars. */
  function card(node, icon, tone) {
    if (!node) return null;
    node.classList.add("stat-card", "tone-" + tone);
    node.querySelector("h2").prepend(el("span", { class: "ico ico-" + icon, attrs: { "aria-hidden": "true" } }));
    return node;
  }
  function section(title, rows) {
    return rows.length ? el("section", {}, [el("h2", { text: title }), rankList(rows)]) : null;
  }
  const top = (list, value) => list.filter(p => value(p) > 0)
    .sort((a, b) => value(b) - value(a) || a.name.localeCompare(b.name, "he")).slice(0, TOP);
  const sum = (list, value) => list.reduce((n, p) => n + value(p), 0);

  async function init() {
    let res;
    try {
      res = await window.MDB.loadPlaces();
    } catch (e) {
      console.error(e);
      $("stats-msg").textContent = "לא הצלחנו לטעון את הנתונים כרגע. נסי שוב בעוד כמה דקות.";
      return;
    }
    let texts = null; // approved comments per place; null = not known now
    if (res.source === "live") {
      try { texts = await window.MDB.loadAllComments(); } catch (e) { console.warn(e); }
    }
    const places = res.places.filter(p => p && p.id && p.name && isValidCoord(Number(p.lat), Number(p.lng)));
    const views = p => Number(p.view_count) || 0;
    // counted like on the cards of the main page
    const comments = p => ownTexts(p).length + (texts.get(p.id) || []).length;

    const rated = places.map(p => ({ p, r: ratingOf(p) })).filter(x => x.r.avg);
    // from 4 up is "high" (like the filter on the map), the rest is "low", so no place is in both lists
    const byRating = (list, sign) => list
      .sort((a, b) => sign * (a.r.avg - b.r.avg) || b.r.count - a.r.count || a.p.name.localeCompare(b.p.name, "he")).slice(0, TOP)
      .map(({ p, r }) => ({ ...row(p), value: [r.avg.toFixed(1) + " ", el("span", { class: "card-heart", text: "♥" }), " (" + r.count + ")"],
        label: "דירוג " + r.avg.toFixed(1) + " מתוך 5, מספר דירוגים: " + r.count }));
    const bars = (list, value) => list.map(p => ({ ...row(p), value: value(p), part: value(p) / value(list[0]) }));

    $("stats").replaceChildren(...[
      el("div", { class: "stat-tiles" }, [
        statTile("חדרי הנקה", places.length),
        statTile("צפיות", sum(places, views)),
        statTile("דירוגים", sum(places, p => ratingOf(p).count)),
        texts && statTile("תגובות", sum(places, comments))
      ]),
      card(growth(places), "growth", "green"),
      places.length ? card(el("section", {}, [el("h2", { text: "לפי אזור" }), rankList(regionRows(places), true)]), "pin", "green") : null,
      card(section("הכי נצפים", bars(top(places, views), views)), "eye", "rose"),
      card(section("הדירוג הכי גבוה", byRating(rated.filter(x => x.r.avg >= 4), -1)), "heart-full", "rose"),
      texts && card(section("הכי הרבה תגובות", bars(top(places, comments), comments)), "comment", "rose"),
      card(section("עודכנו לאחרונה", top(places, updatedTime).map(p => ({ ...row(p), value: formatDate(updatedTime(p)) }))), "clock", "rose"),
      card(section("הדירוג הכי נמוך", byRating(rated.filter(x => x.r.avg < 4), 1)), "heart", "rose")
    ].filter(Boolean));
    $("stats-msg").textContent = res.source === "live" ? ""
      : "המאגר לא זמין כרגע. אלה נתונים שמורים" + (res.exportedAt ? " מ-" + formatDate(res.exportedAt) : "") + ".";
    $("stats-msg").hidden = !$("stats-msg").textContent;
  }
  init();
})();
