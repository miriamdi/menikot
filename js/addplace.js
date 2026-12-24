// מניקות – "add a place" form.
// New places are saved as "pending" by the database and appear on the map only after approval.
(function () {
  "use strict";
  const { isValidCoord } = window.M;
  const $ = id => document.getElementById(id);

  const MAX_PHOTOS = 4;
  const MAX_SIDE = 1600;          // photos are shrunk to at most 1600px on the long side
  const JPEG_QUALITY = 0.82;
  const NOMINATIM = "https://nominatim.openstreetmap.org/";

  const dlg = $("add-dialog");
  const form = $("add-form");
  let pos = null;                 // {lat, lng} chosen for the place
  let city = null;                // from geocoding
  let photos = [];                // [{blob, url}]
  let manualPin = false;          // she placed the pin herself, so editing the address keeps it
  let miniMap = null, pin = null;

  // ------------------------------------------------------------ open / close
  $("open-add").addEventListener("click", () => {
    if ($("add-done").hidden === false) resetForm();
    if (!dlg.open) dlg.showModal();
    $("f-name").focus();
  });
  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
  });

  function resetForm() {
    form.reset();
    photos.forEach(p => URL.revokeObjectURL(p.url));
    photos = [];
    renderPreviews();
    pos = null; city = null; manualPin = false;
    if (pin) { pin.remove(); pin = null; }
    $("f-map").hidden = true;
    $("f-map-hint").hidden = true;
    $("rating-word").textContent = "";
    showError("");
    form.hidden = false;
    $("add-done").hidden = true;
    $("f-submit").disabled = false;
    $("f-submit").textContent = "שליחה";
  }

  function showError(text) {
    const e = $("f-error");
    e.textContent = text;
    e.hidden = !text;
  }

  // ------------------------------------------------------------ mini map
  const PIN_SVG =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#A4503C" stroke="#fff" stroke-width="2" d="M24 3C14.9 3 7.5 10.2 7.5 19.2c0 11.9 14.4 24.6 15 25.1a2.3 2.3 0 0 0 3 0c.6-.5 15-13.2 15-25.1C40.5 10.2 33.1 3 24 3z"/>' +
    '<path fill="#FFF8EE" d="M24 9.5c-.5 0-8 8.6-8 13.5a8 8 0 0 0 16 0c0-4.9-7.5-13.5-8-13.5z"/></svg>';

  function showMap() {
    $("f-map").hidden = false;
    $("f-map-hint").hidden = false;
    if (!miniMap) {
      miniMap = L.map("f-map", { minZoom: 6 }).setView([31.9, 34.9], 7);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
      }).addTo(miniMap);
      miniMap.attributionControl.setPrefix(false);
      miniMap.on("click", e => { showError(""); manualPin = true; setPos(e.latlng.lat, e.latlng.lng); });
    }
    setTimeout(() => miniMap.invalidateSize(), 0);
  }

  function setPos(lat, lng, zoom) {
    if (!isValidCoord(lat, lng)) {
      showError("המיקום שנמצא לא בתוך ישראל. נסו כתובת מדויקת יותר, או לחצו על המפה במקום הנכון.");
      return;
    }
    pos = { lat, lng };
    showMap();
    if (!pin) {
      pin = L.marker([lat, lng], {
        draggable: true, title: "מיקום המקום", alt: "מיקום המקום",
        icon: L.divIcon({ className: "pin-icon", html: PIN_SVG, iconSize: [36, 44], iconAnchor: [18, 43] })
      }).addTo(miniMap);
      pin.on("dragend", () => { const ll = pin.getLatLng(); manualPin = true; pos = { lat: ll.lat, lng: ll.lng }; });
    } else {
      pin.setLatLng([lat, lng]);
    }
    miniMap.setView([lat, lng], zoom || Math.max(miniMap.getZoom() || 0, 16));
  }

  // ------------------------------------------------------------ geocoding (OpenStreetMap Nominatim)
  // Only the typed address is sent, and only when the button is pressed (max 1 request/second).
  let lastGeo = 0;
  async function nominatim(path, params) {
    const wait = 1100 - (Date.now() - lastGeo);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastGeo = Date.now();
    const qs = new URLSearchParams(Object.assign({ format: "jsonv2", "accept-language": "he" }, params));
    const res = await fetch(NOMINATIM + path + "?" + qs.toString());
    if (!res.ok) throw new Error("Geocoding HTTP " + res.status);
    return res.json();
  }
  function cityOf(addr) {
    addr = addr || {};
    return addr.city || addr.town || addr.village || addr.municipality || null;
  }

  async function findAddress() {
    const q = $("f-address").value.trim();
    if (q.length < 3) { showError("כתבו כתובת כדי לאתר אותה במפה."); $("f-address").focus(); return false; }
    const btn = $("f-find");
    btn.disabled = true;
    showError("");
    try {
      const results = await nominatim("search", { q, countrycodes: "il", limit: "1", addressdetails: "1" });
      if (!results.length) {
        showError("לא מצאנו את הכתובת. נסו לכתוב גם את העיר, או לחצו על המפה במקום הנכון.");
        showMap();
        return false;
      }
      const r = results[0];
      city = cityOf(r.address);
      manualPin = false;
      setPos(Number(r.lat), Number(r.lon), 17);
      return Boolean(pos);
    } catch (e) {
      console.warn(e);
      showError("איתור הכתובת לא עבד כרגע. אפשר ללחוץ על המפה במקום הנכון.");
      showMap();
      return false;
    } finally {
      btn.disabled = false;
    }
  }
  $("f-find").addEventListener("click", findAddress);
  $("f-address").addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); findAddress(); }
  });
  $("f-address").addEventListener("input", () => { if (!manualPin) { pos = null; city = null; } });

  $("f-here").addEventListener("click", () => {
    if (!("geolocation" in navigator)) { showError("הדפדפן הזה לא תומך באיתור מיקום."); return; }
    showError("");
    navigator.geolocation.getCurrentPosition(async p => {
      setPos(p.coords.latitude, p.coords.longitude, 17);
      try {
        const r = await nominatim("reverse", { lat: String(p.coords.latitude), lon: String(p.coords.longitude), addressdetails: "1" });
        city = cityOf(r.address);
        if (!$("f-address").value.trim() && r.display_name) {
          const a = r.address || {};
          $("f-address").value = [[a.road, a.house_number].filter(Boolean).join(" "), city].filter(Boolean).join(", ")
            || r.display_name.slice(0, 200);
        }
      } catch (e) { console.warn(e); }
    }, err => {
      showError(err.code === 1 ? "לא ניתנה הרשאה למיקום. אפשר לכתוב כתובת במקום." : "לא הצלחנו לאתר את המיקום. נסו לכתוב כתובת.");
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });

  // ------------------------------------------------------------ hearts rating
  const WORDS = { 5: "מושלם!", 4: "טוב מאוד", 3: "בסדר", 2: "לא משהו", 1: "גרוע" };
  form.querySelectorAll('input[name="rating"]').forEach(r =>
    r.addEventListener("change", () => { $("rating-word").textContent = WORDS[r.value] || ""; }));

  // ------------------------------------------------------------ photos
  // Each photo is redrawn into a new, smaller JPEG. This also removes hidden
  // information stored in the original file, such as the GPS location it was taken at.
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    return new Promise((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/jpeg", JPEG_QUALITY));
  }

  $("f-photos").addEventListener("change", async e => {
    const files = [...e.target.files];
    e.target.value = "";
    showError("");
    for (const f of files) {
      if (photos.length >= MAX_PHOTOS) { showError("אפשר להוסיף עד " + MAX_PHOTOS + " תמונות."); break; }
      if (!f.type.startsWith("image/")) continue;
      try {
        const blob = await shrink(f);
        photos.push({ blob, url: URL.createObjectURL(blob) });
      } catch (err) {
        console.warn(err);
        showError("לא הצלחנו לפתוח את אחת התמונות. נסו תמונה אחרת.");
      }
    }
    renderPreviews();
  });

  function renderPreviews() {
    const box = $("f-previews");
    box.replaceChildren(...photos.map((p, i) => {
      const img = document.createElement("img");
      img.src = p.url;
      img.alt = "תמונה " + (i + 1);
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "preview-remove";
      rm.textContent = "✕";
      rm.setAttribute("aria-label", "הסרת תמונה " + (i + 1));
      rm.addEventListener("click", () => {
        URL.revokeObjectURL(p.url);
        photos.splice(i, 1);
        renderPreviews();
      });
      const wrap = document.createElement("div");
      wrap.className = "preview";
      wrap.append(img, rm);
      return wrap;
    }));
  }

  // ------------------------------------------------------------ submit
  function radio(name) {
    const r = form.querySelector('input[name="' + name + '"]:checked');
    return r ? r.value : "";
  }
  const checked = name => (form.elements[name].checked ? true : null); // unchecked = "unknown", not "no"
  const text = (id, max) => { const v = $(id).value.trim().slice(0, max); return v || null; };

  form.addEventListener("submit", async e => {
    e.preventDefault();
    showError("");

    // spam trap filled in → pretend it worked, send nothing
    if ($("f-website").value) { form.hidden = true; $("add-done").hidden = false; return; }

    if (!window.MDB.hasSupabase()) { showError("שליחת מקומות לא זמינה כרגע."); return; }
    const name = text("f-name", 120);
    if (!name || name.length < 2) { showError("נא לכתוב את שם המקום."); $("f-name").focus(); return; }
    if (!text("f-address", 200)) { showError("נא לכתוב כתובת."); $("f-address").focus(); return; }
    if (!pos && !(await findAddress())) return;   // try to locate the address automatically

    const btn = $("f-submit");
    btn.disabled = true;
    btn.textContent = photos.length ? "מעלות תמונות…" : "שולחות…";
    try {
      const paths = [];
      for (const p of photos) paths.push(await window.MDB.uploadPhoto(p.blob));
      btn.textContent = "שולחות…";

      const lock = radio("has_lock");
      const key = radio("needs_key");
      const seating = radio("seating_type");
      const clean = radio("cleanliness");
      const rating = radio("rating");
      await window.MDB.submitPlace({
        name,
        address: text("f-address", 200),
        city: city ? String(city).slice(0, 60) : null,
        floor_directions: text("f-floor", 300),
        notes: text("f-notes", 1000),
        experience: text("f-experience", 1000),
        lat: Math.round(pos.lat * 1e6) / 1e6,
        lng: Math.round(pos.lng * 1e6) / 1e6,
        has_lock: lock === "" ? null : lock === "true",
        needs_key: key === "" ? null : key === "true",
        seating_type: seating || null,
        seating: seating ? seating !== "none" : null,
        cleanliness: clean ? Number(clean) : null,
        rating: rating ? Number(rating) : null,
        changing_table: checked("changing_table"),
        sink: checked("sink"),
        private_space: checked("private_space"),
        accessible: checked("accessible"),
        photos: paths
      });
      form.hidden = true;
      $("add-done").hidden = false;
      $("add-done").querySelector("button").focus();
    } catch (err) {
      console.error(err);
      showError("השליחה לא הצליחה. בדקו את החיבור לאינטרנט ונסו שוב.");
      btn.disabled = false;
      btn.textContent = "שליחה";
    }
  });
})();
