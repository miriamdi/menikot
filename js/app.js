// מניקות – public map & list
(function () {
  "use strict";
  const { el, normalize, distanceKm, formatDistance, formatDate, UNKNOWN, AMENITIES, isValidCoord,
          SEATING, CLEAN, hearts, countText, ratingOf, updatedOf, updatedTime, ownTexts, timeAgo } = window.M;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  // The first view: from Beer Sheva to the northern border, where the places are.
  const HOME_BOUNDS = [[31.05, 34.5], [33.05, 35.5]];
  const $ = id => document.getElementById(id);

  const state = {
    places: [],          // all loaded places (cleaned)
    visible: [],         // after search + filters
    query: "",
    filters: new Set(),
    sort: "updated",     // "updated" or "distance"
    comments: null,      // Map place.id -> texts of its approved comments; null until loaded
    userPos: null,       // {lat,lng} – kept in memory only, never stored or sent
    isSample: false,
    live: false          // true when places came from the database (so "I've been here" can work)
  };

  // ---------------------------------------------------------- rights card
  // Before the map is created, so the map gets its final size. Once closed it stays closed.
  const RIGHTS_KEY = "menikot-rights-closed";
  let rightsClosed = false;
  try { rightsClosed = localStorage.getItem(RIGHTS_KEY) === "1"; } catch (e) { /* private mode */ }
  $("rights-card").hidden = rightsClosed;
  $("rights-close").addEventListener("click", () => {
    $("rights-card").hidden = true;
    try { localStorage.setItem(RIGHTS_KEY, "1"); } catch (e) { /* private mode */ }
    map.invalidateSize();
  });

  // ------------------------------------------------------------------ map
  const map = L.map("map", { zoomControl: true, zoomSnap: 0.25, minZoom: 7, maxBounds: [[28.8, 33], [34, 37]] });
  map.fitBounds(HOME_BOUNDS);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');

  const PIN_SVG =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#B4566A" stroke="#fff" stroke-width="2" d="M24 3C14.9 3 7.5 10.2 7.5 19.2c0 11.9 14.4 24.6 15 25.1a2.3 2.3 0 0 0 3 0c.6-.5 15-13.2 15-25.1C40.5 10.2 33.1 3 24 3z"/>' +
    '<path fill="#fff" d="M24 9.5c-.5 0-8 8.6-8 13.5a8 8 0 0 0 16 0c0-4.9-7.5-13.5-8-13.5z"/></svg>';
  const pinIcon = L.divIcon({ className: "pin-icon", html: PIN_SVG, iconSize: [42, 51], iconAnchor: [21, 50] });

  const cluster = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 50,
    spiderfyOnMaxZoom: true,
    iconCreateFunction: c => L.divIcon({
      className: "marker-cluster-custom",
      html: "<div>" + Number(c.getChildCount()) + "</div>",
      iconSize: [46, 46]
    })
  });
  map.addLayer(cluster);

  const markers = new Map(); // place.id -> marker
  let userMarker = null;

  // ------------------------------------------------------------- loading
  function clean(p) {
    const lat = Number(p.lat), lng = Number(p.lng);
    if (!p || !p.id || !p.name || !isValidCoord(lat, lng)) return null;
    const out = Object.assign({}, p, { lat, lng });
    out._search = normalize([p.name, p.city, p.address].join(" "));
    out._texts = normalize(ownTexts(p).join(" "));
    return out;
  }

  function showNotice(text, isError) {
    const n = $("notice");
    n.textContent = text;
    n.classList.toggle("is-error", Boolean(isError));
    n.hidden = !text;
  }

  let alertTimer = null;
  function showAlert(text) {
    const a = $("alert");
    a.textContent = text;
    a.hidden = false;
    clearTimeout(alertTimer);
    alertTimer = setTimeout(() => { a.hidden = true; }, 9000);
  }

  // The places from the last visit are kept in this browser, so they can be shown at once
  // while the fresh list is on its way.
  const CACHE_KEY = "menikot-places";
  function readCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY));
      return c && Array.isArray(c.places) && c.places.length ? c : null;
    } catch (e) { return null; }
  }
  function writeCache(places) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), places })); } catch (e) { /* full, or private mode */ }
  }

  /** Show this list. Places already on the page keep their object, so an open place or form still works. */
  function setPlaces(rows) {
    const known = new Map(state.places.map(p => [p.id, p]));
    state.places = rows.map(clean).filter(Boolean).map(p => (known.has(p.id) ? Object.assign(known.get(p.id), p) : p));
    const ids = new Set(state.places.map(p => p.id));
    [...markers.keys()].forEach(id => { if (!ids.has(id)) markers.delete(id); });
    state.places.forEach(p => {
      if (markers.has(p.id)) { markers.get(p.id).setLatLng([p.lat, p.lng]); return; }
      const m = L.marker([p.lat, p.lng], { icon: pinIcon, title: p.name, alt: p.name, keyboard: true });
      m.on("click", () => openPlace(p, null));
      markers.set(p.id, m);
    });
    document.querySelectorAll(".loading").forEach(n => { n.hidden = true; });
    render({ fit: false });
  }

  const oldListNotice = when => {
    const d = formatDate(when);
    return "המאגר אינו זמין כרגע, ולכן מוצגת רשימה שמורה" + (d ? " (מעודכנת ל-" + d + ")" : "") +
      ". ייתכן שחסרים בה חדרי הנקה חדשים. נסו שוב מאוחר יותר.";
  };

  /** Count this visit: only totals are saved (010_site_stats.sql). Not on the test site, and never the admin's own browser. */
  function countVisit() {
    if (location.hostname !== new URL(window.MENIKOT_CONFIG.SITE_URL).hostname || !window.MDB.hasSupabase()) return;
    if (/bot|crawl|spider/i.test(navigator.userAgent)) return;
    const KEY = "menikot-last-visit";
    let first, isNew;
    try {
      if (localStorage.getItem("menikot-admin-session")) return;
      isNew = !Object.keys(localStorage).some(k => k.startsWith("menikot-"));
      first = localStorage.getItem(KEY) !== todayIso();
      localStorage.setItem(KEY, todayIso());
    } catch (e) { return; } // can't remember it, so don't count it again and again
    window.MDB.countVisit(first, isNew, matchMedia("(pointer: coarse)").matches).catch(e => console.warn(e));
  }

  // index.html#place=<id> (the lists in stats.html) opens the card of that place.
  // Closing it goes back to the statistics page if she came from there.
  let linkedId = (/^#place=([\w-]+)$/.exec(location.hash) || [])[1] || "";
  function openLinked() {
    const p = linkedId && !$("report-dialog").open && state.places.find(x => String(x.id) === linkedId);
    if (p) openPlace(p, null);
  }
  function closeLinked() {
    if (!linkedId) return;
    linkedId = "";
    history.replaceState(null, "", location.pathname + location.search); // so a reload doesn't open it again
    if (document.referrer.split(/[?#]/)[0] === new URL("stats.html", location.href).href && history.length > 1) history.back();
  }

  async function init() {
    countVisit(); // before anything is saved in this browser, to know if she is new
    const cache = readCache();
    if (cache) {
      state.live = true; // these came from the database; corrected below if it can't be reached now
      setPlaces(cache.places);
      openLinked();
      loadAllComments();
    }
    let res = null;
    try {
      res = await window.MDB.loadPlaces();
    } catch (e) { console.error(e); }
    while (closeRating) await new Promise(r => setTimeout(r, 300)); // don't redraw under her finger

    if (res && res.source === "live") {
      state.live = true;
      writeCache(res.places);
      if (!cache || JSON.stringify(cache.places) !== JSON.stringify(res.places)) { setPlaces(res.places); openLinked(); }
      loadAllComments();
      return;
    }
    state.live = false;
    if (cache && !(res && Date.parse(res.exportedAt) > cache.at)) { // the last visit is newer than the saved file
      render({ fit: false });
      showNotice(oldListNotice(cache.at));
    } else if (res) {
      state.isSample = res.isSample;
      setPlaces(res.places);
      openLinked();
      showNotice([
        res.isSample ? "⚠️ שימו לב: כל חדרי ההנקה כאן בדויים – נתוני דוגמה לבדיקת האתר בלבד." : "",
        res.source === "fallback" ? oldListNotice(res.exportedAt) : ""
      ].filter(Boolean).join(" "));
    } else {
      document.querySelectorAll(".loading").forEach(n => { n.hidden = true; });
      showNotice("מצטערות, לא הצלחנו לטעון את רשימת חדרי ההנקה כרגע. בדקו את החיבור לאינטרנט ונסו לרענן את העמוד.", true);
      $("result-count").textContent = "";
    }
  }

  // ------------------------------------------------------- filter & render
  const FILTERS = {
    is_clean: p => p.cleanliness === 3,
    top_rated: p => ratingOf(p).avg >= 4
  };

  // ---------------------------------------------------------------- sort
  const byCity = (a, b) => (a.city || "").localeCompare(b.city || "", "he") || a.name.localeCompare(b.name, "he");
  const commentsOf = p => ownTexts(p).length +
    ((state.comments && state.comments.get(p.id)) || []).length;

  // best first (ties go by city and name)
  const SORTS = {
    distance: (a, b) => a._dist - b._dist,
    updated: (a, b) => updatedTime(b) - updatedTime(a)
  };
  const sortButtons = [...document.querySelectorAll(".sort-btn")];
  function setSort(key) {
    state.sort = key;
    sortButtons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.sort === key)));
  }

  /** Fill in the number next to an icon (the words are for screen readers). Hidden when zero. */
  function drawCount(box, n, one, many) {
    box.hidden = !n;
    box.querySelector(".count-n").textContent = n;
    box.querySelector(".count-text").textContent = countText(n, one, many);
  }
  const drawCommentCount = (box, p) => // nothing while the total isn't known yet
    drawCount(box, state.live && !state.comments ? 0 : commentsOf(p), "תגובה אחת", "תגובות");

  /** The number of comments, for a card (the icon comes from the CSS). */
  function cardComments(p) {
    const box = el("span", { class: "card-comments" }, [
      el("span", { class: "count-n", attrs: { "aria-hidden": "true" } }),
      el("span", { class: "count-text visually-hidden" })
    ]);
    drawCommentCount(box, p);
    return box;
  }

  const commentSearch = new Map(); // place.id -> its comments as one text, ready for searching
  let commentsLoading = false;
  async function loadAllComments() {
    if (!state.live || state.comments || commentsLoading) return;
    commentsLoading = true;
    try {
      state.comments = await window.MDB.loadAllComments();
      state.comments.forEach((texts, id) => commentSearch.set(id, normalize(texts.join(" "))));
      if (state.query) render({ fit: false }); // she searched before they arrived
      document.querySelectorAll("#place-list .card-comments").forEach((box, i) => drawCommentCount(box, state.visible[i]));
    } catch (e) { console.warn(e); }
    commentsLoading = false;
  }

  // In comments a word must match from its start (after letters like ה, ב, ש), so that
  // searching for the city לוד doesn't find every comment with the word ילוד.
  const inComments = w => new RegExp("(?:^|[^\\p{L}\\p{N}])[והבכלמש]{0,3}" + w.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"), "u");

  function applyFilters() {
    const q = normalize(state.query);
    const words = q ? q.split(" ").map(w => ({ w, re: inComments(w) })) : [];
    let list = state.places.filter(p =>
      words.every(({ w, re }) => p._search.includes(w) || re.test(p._texts) || re.test(commentSearch.get(p.id) || "")) &&
      [...state.filters].every(key => (FILTERS[key] ? FILTERS[key](p) : p[key] === true))
    );
    if (state.userPos) list.forEach(p => { p._dist = distanceKm(state.userPos, p); });
    const compare = SORTS[state.sort];
    list.sort((a, b) => compare(a, b) || byCity(a, b));
    state.visible = list;
  }

  function render(opts) {
    const ul = $("place-list");
    // the card the open place was opened from: its button is about to be replaced
    const openedFrom = lastOpener && state.visible[[...ul.children].findIndex(li => li.contains(lastOpener))];
    applyFilters();
    const list = state.visible;

    // markers
    cluster.clearLayers();
    cluster.addLayers(list.map(p => markers.get(p.id)));

    // list
    ul.replaceChildren(...list.map(placeCard));
    if (openedFrom && list.includes(openedFrom)) lastOpener = ul.children[list.indexOf(openedFrom)].querySelector("button");
    $("list-empty").hidden = list.length > 0;

    // count (announced to screen readers)
    const total = state.places.length;
    $("result-count").textContent = (list.length === total
      ? total + " חדרי הנקה"
      : "נמצאו " + list.length + " מתוך " + total + " חדרי הנקה") +
      ", מיון לפי " + sortButtons.find(b => b.dataset.sort === state.sort).textContent;

    if (opts && opts.fit && list.length) {
      if (list.length === 1) map.setView([list[0].lat, list[0].lng], 15);
      else map.fitBounds(L.latLngBounds(list.map(p => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 15 });
    }
  }

  // ------------------------------------------------- quick rating: the heart on a card
  // Tap the heart, then one of five hearts: the rating is sent right away.
  // One quick rating per place per day on this device (kept only in this browser).
  const RATED_KEY = id => "menikot-rated-" + id;
  const canReport = p => state.live && UUID.test(String(p.id));
  function ratedToday(p) {
    try { return localStorage.getItem(RATED_KEY(p.id)) === todayIso(); } catch (e) { return false; } // private mode
  }
  let closeRating = null; // closes the open row of hearts, if there is one

  function quickRating(p) {
    const heart = el("button", { class: "card-rate" + (ratedToday(p) ? " is-rated" : ""),
      attrs: { type: "button", "aria-label": "דירוג מהיר: " + p.name, "aria-expanded": "false" } });
    const row = el("span", { class: "rate-row", attrs: { role: "group", "aria-label": "דירוג", hidden: true } });
    const message = el("span", { class: "rate-row rate-message", attrs: { role: "status", hidden: true } });
    let timer = null;
    const say = text => {
      message.textContent = text;
      message.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => { message.hidden = true; }, 2500);
    };
    const close = () => {
      row.hidden = true;
      heart.setAttribute("aria-expanded", "false");
      if (closeRating === close) closeRating = null;
    };
    const send = async n => {
      row.querySelectorAll("button").forEach((b, i) => { b.disabled = true; b.classList.toggle("is-on", i < n); });
      try {
        if (!(await window.MDB.reportPlace(p.id, { rating: n }))) throw new Error("place not found");
      } catch (e) {
        console.warn(e);
        row.querySelectorAll("button").forEach(b => { b.disabled = false; b.classList.remove("is-on"); });
        close();
        say("הדירוג לא נשמר. נסי שוב.");
        return;
      }
      try { localStorage.setItem(RATED_KEY(p.id), todayIso()); } catch (e) { /* ignore */ }
      close();
      heart.classList.add("is-rated");
      say("תודה! הדירוג נשמר.");
      const shown = new Promise(r => setTimeout(r, 1500)); // time to read it before the list is drawn again
      try {
        const fresh = await window.MDB.loadPlace(p.id);
        if (fresh) Object.assign(p, clean(fresh));
      } catch (e) { console.warn(e); } // saved anyway; the next page load shows it
      await shown;
      render({ fit: false });
    };
    row.append(...[1, 2, 3, 4, 5].map(n => {
      const b = el("button", { attrs: { type: "button", "aria-label": n === 1 ? "לב אחד" : n + " לבבות" } });
      b.addEventListener("click", () => send(n));
      return b;
    }));
    heart.addEventListener("click", () => {
      if (!row.hidden) { close(); return; }
      if (ratedToday(p)) { say("כבר דירגת היום. תודה!"); return; }
      if (closeRating) closeRating();
      message.hidden = true;
      row.hidden = false;
      heart.setAttribute("aria-expanded", "true");
      closeRating = close;
    });
    return [heart, row, message];
  }
  document.addEventListener("pointerdown", e => {
    if (closeRating && !e.target.closest(".card-rate, .rate-row")) closeRating();
  }, true);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && closeRating) closeRating(); });

  // One card: name, where, up to a few labels, then when it was updated and its rating.
  function placeCard(p) {
    const where = [p.city, p._dist != null ? formatDistance(p._dist) : null].filter(Boolean).join(" · ");
    const tags = AMENITIES.filter(a => a.filter && p[a.key] === true)
      .map(a => el("span", { class: "tag tag-" + a.key, text: a.label }));
    if (CLEAN[p.cleanliness]) tags.push(el("span", { class: "tag", text: CLEAN[p.cleanliness] }));
    const rate = ratingOf(p);
    const ago = timeAgo(updatedTime(p));
    // the name is the button; it is stretched over the whole card in the CSS
    const open = el("button", { class: "card-title", attrs: { type: "button" }, text: p.name });
    open.addEventListener("click", () => openPlace(p, open));
    return el("li", { class: "place-card" }, [
      open, ...(canReport(p) ? quickRating(p) : []),
      where ? el("span", { class: "card-meta", text: where }) : null,
      tags.length ? el("span", { class: "card-tags" }, tags) : null,
      el("span", { class: "card-foot" }, [
        el("span", { text: ago ? "עודכן " + ago : "" }),
        cardComments(p),
        rate.avg ? el("span", { class: "card-rating",
          attrs: { role: "img", "aria-label": "דירוג " + rate.avg.toFixed(1) + " מתוך 5, " + ratingsText(rate) } }, [
          rate.avg.toFixed(1) + " ", el("span", { class: "card-heart", text: "♥" }), " (" + rate.count + ")"
        ]) : null
      ])
    ]);
  }

  // ------------------------------------------------------------- details
  let lastOpener = null;

  /** Street, number and city. Addresses typed with a comma already include the city. */
  function fullAddress(p) {
    if (!p.address) return p.city;
    return p.address.includes(",") || !p.city ? p.address : p.address + ", " + p.city;
  }

  const cleanClass = p => (CLEAN[p.cleanliness] ? "clean-" + p.cleanliness : "is-empty");

  function drawDates(p) {
    const updated = updatedOf(p);
    $("place-dates").textContent = [
      formatDate(p.created_at) && "העלאה " + formatDate(p.created_at),
      updated && "עדכון אחרון " + formatDate(updated)
    ].filter(Boolean).join(" · ");
  }

  function openPlace(p, opener) {
    lastOpener = opener || document.activeElement;
    $("place-title").textContent = p.name;
    drawDates(p);
    $("place-address").textContent = [fullAddress(p), p._dist != null ? formatDistance(p._dist) + " ממך" : null]
      .filter(Boolean).join(" · ");
    const known = features(p);
    // what is in the room: round icons; everything else: rows below
    const items = list => list.map(f => el("li", { class: "icon-" + f[2] + (f[0] ? "" : " v-no"), text: f[1] }));
    const inRoom = known.filter(f => ROOM_ICONS.includes(f[2]));
    const more = known.filter(f => !ROOM_ICONS.includes(f[2]));
    $("place-amenities").replaceChildren(...(known.length ? items(inRoom)
      : [el("li", { class: "v-unknown", text: "עוד אין פרטים על החדר. היית כאן? ספרי לנו." })]));
    $("place-room").hidden = known.length > 0 && !inRoom.length;
    $("place-more-list").replaceChildren(...items(more));
    $("place-more").hidden = !more.length;
    const rate = ratingOf(p);
    const rEl = $("place-rating");
    rEl.classList.toggle("is-empty", !rate.hearts);
    rEl.replaceChildren(...(rate.hearts ? [ratingButton(p, rate)] : ["עדיין אין דירוגים"]));
    const cEl = $("place-clean");
    cEl.className = "clean-badge " + cleanClass(p);
    cEl.textContent = "ניקיון: " + (CLEAN[p.cleanliness] || UNKNOWN);
    showViews(p);
    renderComments(p);
    renderPhotos(p);
    setupBeenHere(p);
    const ll = Number(p.lat).toFixed(6) + "," + Number(p.lng).toFixed(6); // numbers only – safe in a URL
    $("btn-waze").href = "https://waze.com/ul?ll=" + ll + "&navigate=yes";
    $("btn-gmaps").href = "https://www.google.com/maps/dir/?api=1&destination=" + ll;
    const dlg = $("place-dialog");
    if (!dlg.open) dlg.showModal();
    dlg.querySelector(".sheet-close").focus();
  }

  /** The hearts and how many women rated ("דירוג 1" or "3 דירוגים"). Pressing them opens all the ratings. */
  function ratingButton(p, rate) {
    const count = countText(rate.count, "דירוג 1", "דירוגים");
    const b = el("button", { class: "rating-btn", attrs: { type: "button", "aria-haspopup": "dialog",
      "aria-label": "דירוג " + rate.avg + " מתוך 5, " + count } }, [rate.hearts, el("span", { class: "raters", text: count })]);
    b.addEventListener("click", () => window.MRatings.open(p, canReport(p)));
    return b;
  }
  const ratingsText = rate => countText(rate.count, "דירוג אחד", "דירוגים");

  /** Only what is known, each once: [good?, text, icon (see "icons" in style.css)]. */
  const ROOM_ICONS = ["seat", "table", "sink"];
  function features(p) {
    const either = (v, yes, no, icon) => (v === true ? [true, yes, icon] : v === false ? [false, no, icon] : null);
    return [
      SEATING[p.seating_type] ? [p.seating_type !== "none", SEATING[p.seating_type], "seat"]
        : either(p.seating, "יש איפה לשבת", "אין מושב", "seat"),
      either(p.changing_table, "שידת החתלה", "אין שידת החתלה", "table"),
      either(p.sink, "כיור", "אין כיור", "sink"),
      either(p.private_space, "חדר פרטי", "לא פרטי", "door"),
      either(p.has_lock, "דלת ננעלת", "לא ננעל", "lock"),
      p.needs_key === true ? [false, "צריך מפתח או אישור", "key"] : p.needs_key === false ? [true, "בלי מפתח", "key"] : null,
      either(p.accessible, "נגיש", "לא נגיש", "access")
    ].filter(Boolean);
  }

  // Views: each place is counted once a day per browser, and never for the admin's own browser.
  const VIEW_KEY = id => "menikot-viewed-" + id;
  let viewsFor = null;
  async function showViews(p) {
    const draw = () => {
      const n = Number(p.view_count) || 0;
      $("place-views").hidden = !n;
      $("place-views-n").textContent = n;
      $("place-views-text").textContent = countText(n, "צפייה אחת", "צפיות");
    };
    viewsFor = p.id;
    draw();
    if (!state.live || !UUID.test(String(p.id))) return;
    try {
      if (localStorage.getItem("menikot-admin-session") || localStorage.getItem(VIEW_KEY(p.id)) === todayIso()) return;
      localStorage.setItem(VIEW_KEY(p.id), todayIso());
    } catch (e) { return; } // can't remember it, so don't count it again and again
    try {
      const n = await window.MDB.addView(p.id);
      if (n) p.view_count = n;
      if (viewsFor === p.id) draw();
    } catch (e) { console.warn(e); }
  }

  function renderPhotos(p) {
    const box = $("place-photos");
    const urls = (Array.isArray(p.photos) ? p.photos : []).map(window.MDB.photoUrl).filter(Boolean);
    box.replaceChildren(...urls.map((u, i) =>
      el("a", { attrs: { href: u, target: "_blank", rel: "noopener noreferrer" } }, [
        el("img", { attrs: { src: u, alt: "תמונה " + (i + 1) + " של " + p.name, loading: "lazy" } })
      ])));
    box.hidden = urls.length === 0;
  }

  // Visitor comments, newest first, each with its date. The last ones are what
  // whoever added the place wrote: the description, her impression and how to get there (dated when it was added).
  let commentsFor = null;
  async function renderComments(p) {
    const box = $("place-comments");
    const first = ownTexts(p).map((comment, i) =>
      ({ comment, created_at: p.created_at, rating: i === 0 ? p.rating : null })); // her rating once
    const draw = rows => {
      box.replaceChildren(
        el("h3", { class: "amenities-title", text: "מה כתבו מבקרות" }),
        ...rows.map(r => el("div", { class: "comment" }, [
          el("p", { text: r.comment }),
          el("p", { class: "comment-meta", text: [formatDate(r.created_at), hearts(r.rating)].filter(Boolean).join(" · ") })
        ])));
      box.hidden = !rows.length;
    };
    commentsFor = p.id;
    draw(first);
    if (!state.live) return;
    try {
      const rows = await window.MDB.loadComments(p.id);
      if (commentsFor === p.id && rows.length) draw(rows.concat(first)); // unless another place was opened meanwhile
    } catch (e) { console.warn(e); }
  }

  // "The place exists": saved right away, and the rate / comment / change form opens.
  // It counts once per place per day on this device (kept only in this browser).
  const VISIT_KEY = id => "menikot-visited-" + id;
  function todayIso() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function visitedToday(p) {
    try { return localStorage.getItem(VISIT_KEY(p.id)) === todayIso(); } catch (e) { return false; } // private mode
  }
  let beenHerePlace = null;
  function setupBeenHere(p) {
    const canVisit = state.live && UUID.test(String(p.id));
    $("been-here").hidden = !canVisit;
    beenHerePlace = canVisit ? p : null;
    $("been-here-msg").textContent = "";
  }

  const visitsInProgress = new Set();
  async function markVisit(p) {
    const say = text => {
      if (beenHerePlace !== p) return; // another place was opened meanwhile
      window.MReport.note(p, text);
      if (!$("been-here-msg").textContent) $("been-here-msg").textContent = text; // unless the form was already sent
    };
    let message = "תודה! עדכנו שחדר ההנקה עדיין קיים.";
    if (visitedToday(p)) { say(message); return; } // already counted today
    if (visitsInProgress.has(p.id)) return;
    visitsInProgress.add(p.id);
    try {
      const d = await window.MDB.markVisited(p.id);
      if (!d) throw new Error("not updated");
      p.last_used = d;
      p.updated_at = new Date().toISOString();
      p.visit_count = (Number(p.visit_count) || 0) + 1;
      try { localStorage.setItem(VISIT_KEY(p.id), todayIso()); } catch (e) { /* ignore */ }
      render({ fit: false }); // move it to its new spot in the list right away
    } catch (e) {
      console.warn(e);
      message = "האישור שחדר ההנקה עדיין קיים לא נשמר. אפשר לנסות שוב בעוד רגע.";
    }
    visitsInProgress.delete(p.id);
    if (beenHerePlace === p) drawDates(p);
    say(message);
  }

  $("btn-been-here").addEventListener("click", () => {
    const p = beenHerePlace;
    if (!p) return;
    $("been-here-msg").textContent = "";
    window.MReport.open(p, async ({ hasComment, hasPhotos }) => {
      try {
        const fresh = await window.MDB.loadPlace(p.id);
        if (fresh) Object.assign(p, clean(fresh));
      } catch (e) { console.warn(e); } // saved anyway; the next page load shows it
      render({ fit: false });
      openPlace(p, lastOpener);
      $("been-here-msg").textContent = "תודה! העדכון נשמר." +
        (hasComment && hasPhotos ? " הטקסט והתמונות יופיעו אחרי בדיקה."
          : hasPhotos ? " התמונות יופיעו אחרי בדיקה." : hasComment ? " הטקסט יופיע אחרי בדיקה." : "");
    });
    markVisit(p); // after opening, so its message shows in the form
  });

  const dialog = $("place-dialog");
  dialog.addEventListener("click", e => {
    if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
  });
  dialog.addEventListener("close", () => {
    closeLinked();
    if (lastOpener && document.contains(lastOpener) && lastOpener.focus) lastOpener.focus();
  });

  // ---------------------------------------------------------- search
  const input = $("search-input");
  let debounce = null;
  input.addEventListener("input", () => {
    $("search-clear").hidden = !input.value;
    clearTimeout(debounce);
    debounce = setTimeout(() => { state.query = input.value; render({ fit: false }); }, 200);
  });
  $("search-form").addEventListener("submit", e => {
    e.preventDefault();
    clearTimeout(debounce);
    state.query = input.value;
    render({ fit: true });
    input.blur(); // close the phone keyboard
  });
  $("search-clear").addEventListener("click", () => {
    input.value = "";
    state.query = "";
    $("search-clear").hidden = true;
    render({ fit: false });
    input.focus();
  });

  // ---------------------------------------------------------- filters
  document.querySelectorAll(".chip[data-filter]").forEach(chip => {
    chip.addEventListener("click", () => {
      const key = chip.dataset.filter;
      const on = !state.filters.has(key);
      on ? state.filters.add(key) : state.filters.delete(key);
      chip.setAttribute("aria-pressed", String(on));
      const n = filterMenu.querySelectorAll('[aria-pressed="true"]').length;
      $("filter-count").textContent = n;
      $("filter-count").hidden = !n;
      render({ fit: false });
    });
  });

  // the filter menu closes on a tap outside it, or with Escape
  const filterMenu = $("filter-menu");
  let closedAt = 0; // when a tap outside last closed the menu or the map bubble
  document.addEventListener("pointerdown", e => {
    if (filterMenu.open && !filterMenu.contains(e.target)) { filterMenu.open = false; closedAt = Date.now(); }
  }, true); // capture: the map stops some of these events
  filterMenu.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !filterMenu.open) return;
    filterMenu.open = false;
    filterMenu.querySelector("summary").focus();
  });

  // ---------------------------------------------------------- sort buttons
  sortButtons.forEach(b => b.addEventListener("click", () => {
    if (b.dataset.sort === "distance" && !state.userPos) { nearBtn.click(); return; } // asks for the location first
    setSort(b.dataset.sort);
    render({ fit: false });
  }));

  // ---------------------------------------------------------- add a place from the map
  // A tap on an empty spot offers to add a place there. A tap that only closes something doesn't.
  const addHere = el("button", { class: "btn btn-primary btn-small", attrs: { type: "button", dir: "rtl" }, text: "＋ הוספת חדר הנקה כאן" });
  const addBubble = L.popup({ closeButton: false, className: "add-bubble", minWidth: 0 }).setContent(addHere);
  map.on("popupclose", () => { closedAt = Date.now(); });
  map.on("click", e => {
    if (Date.now() - closedAt < 500) return;
    addBubble.setLatLng(e.latlng).openOn(map);
  });
  addHere.addEventListener("click", () => {
    const at = addBubble.getLatLng();
    map.closePopup(addBubble);
    window.MAdd.openAt(at.lat, at.lng, map.getZoom());
  });

  // ---------------------------------------------------------- view toggle
  function setView(v) {
    document.querySelector(".layout").dataset.view = v;
    $("view-map").setAttribute("aria-pressed", String(v === "map"));
    $("view-list").setAttribute("aria-pressed", String(v === "list"));
    if (v === "map") setTimeout(() => map.invalidateSize(), 0);
  }
  $("view-map").addEventListener("click", () => setView("map"));
  $("view-list").addEventListener("click", () => setView("list"));

  // ---------------------------------------------------------- near me
  // Location is requested only when this button is tapped, used in memory
  // to sort and centre the map, and never stored or sent anywhere.
  const nearBtn = $("near-me");
  nearBtn.addEventListener("click", () => {
    if (!("geolocation" in navigator)) {
      showAlert("הדפדפן הזה לא תומך באיתור מיקום. אפשר לחפש לפי עיר.");
      return;
    }
    nearBtn.setAttribute("aria-busy", "true");
    navigator.geolocation.getCurrentPosition(pos => {
      nearBtn.removeAttribute("aria-busy");
      $("alert").hidden = true;
      state.userPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setSort("distance");
      if (userMarker) userMarker.remove();
      userMarker = L.marker([state.userPos.lat, state.userPos.lng], {
        icon: L.divIcon({ className: "", html: '<div class="user-dot"></div>', iconSize: [18, 18] }),
        title: "המיקום שלך", alt: "המיקום שלך", interactive: false, keyboard: false
      }).addTo(map);
      render({ fit: false });
      const nearest = state.visible.slice(0, 3);
      if (nearest.length) {
        const b = L.latLngBounds([[state.userPos.lat, state.userPos.lng]].concat(nearest.map(p => [p.lat, p.lng])));
        map.fitBounds(b, { padding: [50, 50], maxZoom: 15 });
      } else {
        map.setView([state.userPos.lat, state.userPos.lng], 13);
      }
    }, err => {
      nearBtn.removeAttribute("aria-busy");
      const msg = err.code === 1
        ? "לא ניתנה הרשאה למיקום. אפשר לאשר אותה בהגדרות הדפדפן, או לחפש לפי עיר."
        : "לא הצלחנו לאתר את המיקום כרגע. נסו שוב, או חפשו לפי עיר.";
      showAlert(msg);
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  });

  init();
})();
