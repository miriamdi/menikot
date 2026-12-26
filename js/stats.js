// מניקות – public statistics page. Uses only what the map already shows about each place.
(function () {
  "use strict";
  const { el, isValidCoord, formatDate, ratingOf, updatedTime, ownTexts, rankList, statTile } = window.M;
  const $ = id => document.getElementById(id);
  const TOP = 10;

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
    let counts = null; // approved comments per place; null = not known now
    if (res.source === "live") {
      try { counts = await window.MDB.loadCommentCounts(); } catch (e) { console.warn(e); }
    }
    const places = res.places.filter(p => p && p.id && p.name && isValidCoord(Number(p.lat), Number(p.lng)));
    const views = p => Number(p.view_count) || 0;
    // counted like on the cards of the main page
    const comments = p => ownTexts(p).length + (counts.get(p.id) || 0);

    const rated = places.map(p => ({ p, r: ratingOf(p) })).filter(x => x.r.avg);
    // from 4 up is "high" (like the filter on the map), the rest is "low", so no place is in both lists
    const byRating = (list, sign) => list
      .sort((a, b) => sign * (a.r.avg - b.r.avg) || b.r.count - a.r.count || a.p.name.localeCompare(b.p.name, "he")).slice(0, TOP)
      .map(({ p, r }) => ({ name: p.name, note: p.city, value: r.avg.toFixed(1) + " ♥ (" + r.count + ")",
        label: "דירוג " + r.avg.toFixed(1) + " מתוך 5, מספר דירוגים: " + r.count }));
    const bars = (list, value) => list.map(p => ({ name: p.name, note: p.city, value: value(p), part: value(p) / value(list[0]) }));

    $("stats").replaceChildren(...[
      el("div", { class: "stat-tiles" }, [
        statTile("מקומות", places.length),
        statTile("צפיות", sum(places, views)),
        statTile("דירוגים", sum(places, p => ratingOf(p).count)),
        counts && statTile("תגובות", sum(places, comments))
      ]),
      section("הכי נצפים", bars(top(places, views), views)),
      section("הדירוג הכי גבוה", byRating(rated.filter(x => x.r.avg >= 4), -1)),
      section("הדירוג הכי נמוך", byRating(rated.filter(x => x.r.avg < 4), 1)),
      counts && section("הכי הרבה תגובות", bars(top(places, comments), comments)),
      section("עודכנו לאחרונה", top(places, updatedTime).map(p => ({ name: p.name, note: p.city,
        value: formatDate(updatedTime(p)) })))
    ].filter(Boolean));
    $("stats-msg").textContent = res.source === "live" ? ""
      : "המאגר לא זמין כרגע. אלה נתונים שמורים" + (res.exportedAt ? " מ-" + formatDate(res.exportedAt) : "") + ".";
    $("stats-msg").hidden = !$("stats-msg").textContent;
  }
  init();
})();
