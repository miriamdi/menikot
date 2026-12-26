// מניקות – admin page: edit, publish or delete what visitors sent.
// Login is a link sent by email. This page only shows buttons: the database itself
// (Row Level Security + is_admin()) decides who may read or change anything.
(function () {
  "use strict";
  const C = window.MENIKOT_CONFIG;
  const { el, isValidCoord, formatDate, SEATING, CLEAN, hearts } = window.M;
  const $ = id => document.getElementById(id);
  const BASE = C.SUPABASE_URL.replace(/\/$/, "");
  const KEY = "menikot-admin-session";
  const YES_NO = [["", "לא ידוע"], ["true", "כן"], ["false", "לא"]];
  let session = null, tab = "pending";

  function say(text, isError) {
    $("msg").textContent = text;
    $("msg").classList.toggle("is-error", Boolean(isError));
    $("msg").hidden = !text;
    if (text) $("msg").scrollIntoView({ block: "nearest" });
  }

  // ------------------------------------------------------------ session
  function store(s) {
    session = s;
    try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch (e) { /* private mode */ }
  }

  async function call(path, opts, token) {
    const res = await fetch(BASE + path, Object.assign({}, opts, {
      headers: Object.assign({ apikey: C.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
        token ? { Authorization: "Bearer " + token } : {}, (opts && opts.headers) || {})
    }));
    const text = await res.text();
    if (!res.ok) {
      const err = new Error("HTTP " + res.status + " " + text.slice(0, 200));
      err.status = res.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }

  /** Request as the logged-in admin; renews the login shortly before it expires. */
  async function api(path, opts) {
    if (!session) throw new Error("not logged in");
    if (Date.now() > session.expires - 60000) {
      try {
        const t = await call("/auth/v1/token?grant_type=refresh_token", {
          method: "POST", body: JSON.stringify({ refresh_token: session.refresh })
        });
        store({ access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 });
      } catch (e) {
        if (e.status) { store(null); showLogin("ההתחברות פגה. צריך להתחבר שוב."); }
        throw e;
      }
    }
    return call(path, opts, session.access);
  }

  /** Coming back from the email link: the login is in the part of the address after #. */
  function readLink() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.has("access_token") && !h.has("error_description")) return null;
    history.replaceState(null, "", location.pathname);
    if (h.has("access_token")) {
      store({ access: h.get("access_token"), refresh: h.get("refresh_token"),
        expires: Date.now() + Number(h.get("expires_in") || 3600) * 1000 });
      return null;
    }
    return "הקישור לא תקף או שפג תוקפו. בקשו קישור חדש.";
  }

  function showLogin(text) {
    $("login").hidden = false;
    $("panel").hidden = true;
    $("logout").hidden = true;
    say(text || "", Boolean(text));
  }

  $("login").addEventListener("submit", async e => {
    e.preventDefault();
    const btn = e.target.querySelector("button");
    btn.disabled = true;
    try {
      await call("/auth/v1/otp?redirect_to=" + encodeURIComponent(location.origin + location.pathname), {
        method: "POST", body: JSON.stringify({ email: $("email").value.trim().toLowerCase(), create_user: true })
      });
      say("שלחנו קישור כניסה לאימייל. פתחו אותו במכשיר הזה.");
    } catch (err) {
      console.error(err);
      say(err.status === 429 ? "נשלחו יותר מדי קישורים. נסו שוב בעוד שעה." : "שליחת הקישור לא הצליחה. נסו שוב.", true);
    }
    btn.disabled = false;
  });

  $("logout").addEventListener("click", async () => {
    try { await api("/auth/v1/logout?scope=local", { method: "POST" }); } catch (e) { console.warn(e); }
    store(null);
    showLogin();
  });

  // ------------------------------------------------------------ small form helpers
  function input(label, value, attrs) {
    const long = attrs && attrs.rows;
    const node = el(long ? "textarea" : "input", { attrs: Object.assign(long ? {} : { type: "text" }, attrs) });
    node.value = value == null ? "" : value;
    return { row: el("label", { class: "f-row" }, [label, node]), node };
  }
  function select(label, value, options) {
    const node = el("select", {}, options.map(o => el("option", { text: o[1], attrs: { value: o[0] } })));
    node.value = value == null ? "" : String(value);
    return { row: el("label", { class: "f-row" }, [label, node]), node };
  }
  function button(text, cls, onClick) {
    const b = el("button", { class: "btn " + cls, text, attrs: { type: "button" } });
    b.addEventListener("click", async () => {
      const all = b.parentElement.querySelectorAll("button");
      all.forEach(x => { x.disabled = true; });
      try { await onClick(); } catch (e) { console.error(e); if (session) say("הפעולה לא הצליחה: " + e.message, true); }
      all.forEach(x => { x.disabled = false; });
    });
    return b;
  }

  // ------------------------------------------------------------ one place
  const TEXTS = [
    ["name", "שם", { maxlength: 120 }],
    ["address", "כתובת מלאה (רחוב, מספר, עיר)", { maxlength: 200 }],
    ["city", "עיר", { maxlength: 60 }],
    ["floor_directions", "קומה / איך מגיעות", { maxlength: 300 }],
    ["notes", "הסבר", { maxlength: 1000, rows: 3 }],
    ["experience", "איך הייתה החוויה", { maxlength: 1000, rows: 3 }],
    ["uploaded_by", "הועלה על ידי", { maxlength: 120 }]
  ];
  const CHOICES = [
    ["rating", "דירוג", [["", "אין"]].concat([1, 2, 3, 4, 5].map(n => [String(n), hearts(n)]))],
    ["cleanliness", "ניקיון", [["", "לא ידוע"], ["3", CLEAN[3]], ["2", CLEAN[2]], ["1", CLEAN[1]]]],
    ["seating_type", "על מה יושבות", [["", "לא ידוע"]].concat(Object.entries(SEATING))],
    ["needs_key", "צריך מפתח / אישור", YES_NO],
    ["has_lock", "דלת ננעלת", YES_NO],
    ["changing_table", "שידת החתלה", YES_NO],
    ["sink", "כיור", YES_NO],
    ["private_space", "חדר פרטי", YES_NO],
    ["accessible", "נגיש", YES_NO]
  ];
  const typed = v => (v === "" ? null : v === "true" ? true : v === "false" ? false : /^\d+$/.test(v) ? Number(v) : v);

  function placeItem(p) {
    const box = el("details", { class: "admin-item" }, [
      el("summary", { text: [p.name, p.city, formatDate(p.created_at)].filter(Boolean).join(" · ") })
    ]);
    box.addEventListener("toggle", () => { if (box.open && box.children.length === 1) box.append(placeForm(p, box)); });
    return box;
  }

  function placeForm(p, box) {
    const f = {};
    const texts = TEXTS.map(t => (f[t[0]] = input(t[1], p[t[0]], t[2])).row);
    const choices = CHOICES.map(c => (f[c[0]] = select(c[1], p[c[0]], c[2])).row);
    let pos = isValidCoord(p.lat, p.lng) ? { lat: p.lat, lng: p.lng } : null;
    let photos = (p.photos || []).slice();
    const removed = [];

    // map
    const mapBox = el("div", { class: "mini-map", attrs: { dir: "ltr" } });
    const map = L.map(mapBox, { minZoom: 6 }).setView(pos ? [pos.lat, pos.lng] : [31.8, 34.9], pos ? 16 : 7);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(map);
    let pin = null;
    function setPos(lat, lng, move) {
      pos = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
      if (!pin) {
        pin = L.marker([lat, lng], { draggable: true, alt: "מיקום חדר ההנקה",
          icon: L.icon({ iconUrl: "vendor/leaflet/images/marker-icon.png", iconSize: [25, 41], iconAnchor: [12, 41] }) }).addTo(map);
        pin.on("dragend", () => { const l = pin.getLatLng(); setPos(l.lat, l.lng); });
      } else pin.setLatLng([lat, lng]);
      if (move) map.setView([lat, lng], 17);
    }
    if (pos) setPos(pos.lat, pos.lng);
    map.on("click", e => setPos(e.latlng.lat, e.latlng.lng));
    setTimeout(() => map.invalidateSize(), 50);
    const find = button("איתור הכתובת במפה", "btn-secondary btn-small", async () => {
      const q = new URLSearchParams({ q: f.address.node.value, countrycodes: "il", limit: "1", format: "jsonv2", "accept-language": "he" });
      const res = await fetch("https://nominatim.openstreetmap.org/search?" + q);
      const r = res.ok ? await res.json() : [];
      if (r.length) { setPos(Number(r[0].lat), Number(r[0].lon), true); say(""); }
      else say("הכתובת לא נמצאה. אפשר ללחוץ על המפה במקום הנכון.", true);
    });

    // photos
    const pics = el("div", { class: "previews" });
    function drawPhotos() {
      pics.replaceChildren(...photos.map(path => {
        const x = el("button", { class: "preview-remove", text: "✕", attrs: { type: "button", "aria-label": "הסרת תמונה" } });
        x.addEventListener("click", () => { removed.push(path); photos = photos.filter(o => o !== path); drawPhotos(); });
        const url = window.MDB.photoUrl(path);
        return el("div", { class: "preview" }, [
          el("a", { attrs: { href: url, target: "_blank", rel: "noopener" } }, [el("img", { attrs: { src: url, alt: "תמונה" } })]), x]);
      }));
    }
    drawPhotos();

    async function save(status) {
      const row = { status, photos };
      TEXTS.forEach(t => { row[t[0]] = f[t[0]].node.value.trim() || null; });
      CHOICES.forEach(c => { row[c[0]] = typed(f[c[0]].node.value); });
      if (row.seating_type) row.seating = row.seating_type !== "none";
      if (pos) { row.lat = pos.lat; row.lng = pos.lng; }
      if (!row.name || row.name.length < 2) { say("חסר שם לחדר ההנקה.", true); return; }
      if (status === "approved" && !(pos && isValidCoord(pos.lat, pos.lng))) {
        say("אי אפשר לפרסם בלי מיקום בישראל על המפה.", true);
        return;
      }
      const rows = await api("/rest/v1/places?id=eq." + p.id, {
        method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(row)
      });
      if (!rows.length) throw new Error("לא נשמר, אין הרשאה");
      await deleteFiles(removed);
      say(status === "approved" ? "״" + row.name + "״ מופיע עכשיו באתר." : "נשמר. חדר ההנקה עדיין לא מופיע באתר.");
      await load();
    }

    const live = p.status === "approved";
    return el("div", { class: "add-form" }, [
      ...texts.slice(0, 2), find, mapBox, ...texts.slice(2),
      el("div", { class: "admin-grid" }, choices), pics,
      el("div", { class: "admin-actions" }, [
        button(live ? "שמירה" : "שמירה ופרסום באתר", "btn-primary", () => save("approved")),
        button(live ? "הסתרה מהאתר" : "שמירה בלי פרסום", "btn-secondary", () => save("pending")),
        button("מחיקה", "btn-danger", async () => {
          if (!confirm("למחוק לתמיד את ״" + p.name + "״?")) return;
          const rows = await api("/rest/v1/places?id=eq." + p.id, { method: "DELETE", headers: { Prefer: "return=representation" } });
          if (!rows.length) throw new Error("לא נמחק, אין הרשאה");
          await deleteFiles(p.photos || []);
          box.remove();
          say("נמחק.");
        })
      ])
    ]);
  }

  async function deleteFiles(paths) {
    if (!paths.length) return;
    try {
      await api("/storage/v1/object/place-photos", { method: "DELETE", body: JSON.stringify({ prefixes: paths }) });
    } catch (e) { console.warn("Photos were not removed from storage:", e); }
  }

  // ------------------------------------------------------------ one comment
  function commentItem(r) {
    const text = input("תגובה", r.comment, { maxlength: 1000, rows: 3 });
    const box = el("section", { class: "admin-item" }, [el("div", { class: "admin-pad add-form" }, [
      el("p", { text: [(r.places || {}).name, formatDate(r.created_at), hearts(r.rating)].filter(Boolean).join(" · ") }),
      text.row,
      el("div", { class: "admin-actions" }, [
        button("פרסום", "btn-primary", () => finish({ comment: text.node.value.trim() || null, comment_status: "approved" }, "התגובה פורסמה.")),
        // the rating stays; only the text is never shown
        button("לא לפרסם", "btn-danger", () => finish({ comment_status: "rejected" }, "התגובה לא תפורסם."))
      ])
    ])]);
    async function finish(patch, done) {
      const rows = await api("/rest/v1/place_reports?id=eq." + r.id, {
        method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(patch)
      });
      if (!rows.length) throw new Error("לא נשמר, אין הרשאה");
      box.remove();
      say(done);
    }
    return box;
  }

  // ------------------------------------------------------------ one photo for an existing place
  function photoItem(r) {
    const url = window.MDB.photoUrl(r.path);
    const box = el("section", { class: "admin-item" }, [el("div", { class: "admin-pad add-form" }, [
      el("p", { text: [(r.places || {}).name, formatDate(r.created_at)].filter(Boolean).join(" · ") }),
      el("a", { attrs: { href: url, target: "_blank", rel: "noopener" } }, [
        el("img", { class: "admin-photo", attrs: { src: url, alt: "תמונה שמחכה לאישור" } })]),
      el("div", { class: "admin-actions" }, [
        button("פרסום", "btn-primary", async () => {
          if (!(await api("/rest/v1/rpc/approve_place_photo", { method: "POST", body: JSON.stringify({ p_photo: r.id }) }))) {
            throw new Error("התמונה כבר טופלה");
          }
          box.remove();
          say("התמונה פורסמה.");
        }),
        button("מחיקה", "btn-danger", async () => {
          // only while it is still waiting, so a photo published in another window is never deleted
          const rows = await api("/rest/v1/place_photos?status=eq.pending&id=eq." + r.id, {
            method: "DELETE", headers: { Prefer: "return=representation" } });
          if (!rows.length) throw new Error("התמונה כבר טופלה");
          await deleteFiles([r.path]);
          box.remove();
          say("התמונה נמחקה.");
        })
      ])
    ])]);
    return box;
  }

  // ------------------------------------------------------------ lists
  const ITEMS = { comments: commentItem, photos: photoItem };
  async function load() {
    const wanted = tab;
    if (wanted === "stats") {
      const view = await window.MAdminStats.view(api);
      if (wanted === tab) $("items").replaceChildren(view);
      return;
    }
    const rows = await api(wanted === "photos"
      ? "/rest/v1/place_photos?select=*,places(name)&status=eq.pending&order=created_at.desc"
      : wanted === "comments"
      ? "/rest/v1/place_reports?select=*,places(name)&comment_status=eq.pending&comment=not.is.null&order=created_at.desc"
      : "/rest/v1/places?select=*&status=eq." + wanted + "&order=" + (wanted === "pending" ? "created_at.desc" : "name.asc"));
    if (wanted !== tab) return; // another tab was opened meanwhile
    $("items").replaceChildren(...(rows.length
      ? rows.map(r => (ITEMS[wanted] || placeItem)(r))
      : [el("p", { class: "list-empty", text: "אין כאן כלום כרגע." })]));
  }

  document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => {
    tab = b.dataset.tab;
    document.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    say("");
    load().catch(e => { console.error(e); if (session) say("הטעינה לא הצליחה.", true); });
  }));

  async function start() {
    const linkError = readLink();
    if (!session) { try { session = JSON.parse(localStorage.getItem(KEY)); } catch (e) { session = null; } }
    if (!session) { showLogin(linkError); return; }
    try {
      if (!(await api("/rest/v1/rpc/is_admin", { method: "POST", body: "{}" }))) {
        store(null);
        showLogin("לאימייל הזה אין הרשאת ניהול.");
        return;
      }
      $("login").hidden = true;
      $("panel").hidden = false;
      $("logout").hidden = false;
      await load();
    } catch (e) {
      console.error(e);
      if (e.status === 401) { store(null); showLogin("צריך להתחבר שוב."); }
      else if (session) say("הטעינה לא הצליחה. בדקו את החיבור ורעננו.", true);
    }
  }
  start();
})();
