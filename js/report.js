// מניקות – "rate / something changed" form for a place that is already on the map.
// Ratings and yes/no changes update the place right away, with today's date.
// Free text and photos are saved but shown only after approval (see supabase/003 and 009).
(function () {
  "use strict";
  const { el, SEATING, CLEAN, UNKNOWN } = window.M;
  const $ = id => document.getElementById(id);
  const YES_NO = [["true", "כן"], ["false", "לא"]];

  // key = database column; param = report_place() argument
  const CHANGES = [
    { key: "needs_key",      label: "צריך מפתח או אישור?", options: YES_NO },
    { key: "has_lock",       label: "אפשר לנעול את הדלת?", options: YES_NO },
    { key: "seating_type",   label: "על מה יושבות?", options: Object.entries(SEATING) },
    { key: "cleanliness",    label: "כמה נקי?", options: [["3", CLEAN[3]], ["2", CLEAN[2]], ["1", CLEAN[1]]] },
    { key: "changing_table", label: "יש שידת החתלה?", options: YES_NO },
    { key: "sink",           label: "יש כיור?", options: YES_NO },
    { key: "private_space",  label: "יש חדר / תא פרטי?", options: YES_NO },
    { key: "accessible",     label: "נגיש?", options: YES_NO }
  ];

  const dlg = $("report-dialog");
  const form = $("report-form");
  let place = null, onSaved = null;
  let sent = "";                  // the answers already saved, so trying again after a photo problem won't save them twice
  const photos = window.MPhotos.picker($("rp-photos"), $("rp-previews"), showError);

  function showError(text) {
    $("rp-error").textContent = text;
    $("rp-error").hidden = !text;
  }

  function changeRow(c) {
    const now = c.options.find(o => o[0] === String(place[c.key]));
    const choice = (value, label, checked) => {
      const input = el("input", { attrs: { type: "radio", name: c.key, value } });
      input.defaultChecked = checked;
      input.checked = checked;
      return el("label", {}, [input, el("span", { text: label })]);
    };
    return el("fieldset", { class: "f-row" }, [
      el("legend", {}, [c.label + " ", el("span", { class: "opt", text: "(רשום: " + (now ? now[1] : UNKNOWN) + ")" })]),
      el("div", { class: "seg" }, [choice("", "ללא שינוי", true)].concat(c.options.map(o => choice(o[0], o[1], false))))
    ]);
  }

  function open(p, saved) {
    place = p;
    onSaved = saved;
    form.reset();
    photos.reset();
    sent = "";
    showError("");
    $("rp-place").textContent = p.name;
    $("rp-saved").textContent = "";
    $("rp-changes").open = false;
    // cleanliness matters most, so it is always visible next to the rating
    $("rp-clean").replaceChildren(changeRow(CHANGES.find(c => c.key === "cleanliness")));
    $("rp-change-list").replaceChildren(...CHANGES.filter(c => c.key !== "cleanliness").map(changeRow));
    $("rp-submit").disabled = false;
    dlg.showModal();
    dlg.querySelector(".sheet-close").focus();
  }

  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
  });

  const picked = name => {
    const r = form.querySelector('input[name="' + name + '"]:checked');
    return r ? r.value : "";
  };
  const typed = v => (v === "true" ? true : v === "false" ? false : /^\d+$/.test(v) ? Number(v) : v);

  form.addEventListener("submit", async e => {
    e.preventDefault();
    showError("");
    if (photos.busy()) { showError("התמונות עוד בהכנה. נסו שוב בעוד רגע."); return; }
    const report = {};
    if (picked("rating")) report.rating = Number(picked("rating"));
    const comment = $("rp-comment").value.trim();
    if (comment) report.comment = comment;
    const changed = {};
    CHANGES.forEach(c => { const v = picked(c.key); if (v !== "") changed[c.key] = typed(v); });
    Object.assign(report, changed);
    const told = Object.keys(report).length > 0;
    // nothing to add ("the place exists" is already saved), or spam trap filled in → close quietly
    if ((!told && !photos.count() && !sent) || $("rp-website").value) { dlg.close(); return; }

    const btn = $("rp-submit"), forPlace = place, done = onSaved;
    const hasPhotos = photos.count() > 0;
    const finish = () => { btn.disabled = false; btn.textContent = "שמירה"; };
    btn.disabled = true;
    try {
      const answers = JSON.stringify(report);
      if (told && answers !== sent) {
        if (!(await window.MDB.reportPlace(forPlace.id, report))) throw new Error("place not found");
        sent = answers;
      }
    } catch (err) {
      console.error(err);
      showError("השליחה לא הצליחה. בדקו את החיבור לאינטרנט ונסו שוב.");
      finish();
      return;
    }
    if (hasPhotos) {
      btn.textContent = "מעלות תמונות…";
      try {
        if (!(await window.MDB.addPlacePhotos(forPlace.id, await photos.upload()))) throw new Error("place not found");
      } catch (err) {
        console.error(err);
        showError((sent ? "הפרטים נשמרו, אבל התמונות לא נשלחו." : "התמונות לא נשלחו.") + " נסו שוב, או הסירו אותן ולחצו על שמירה.");
        finish();
        return;
      }
    }
    finish();
    dlg.close();
    done({ hasComment: Boolean(comment), hasPhotos });
  });

  /** Show above the form whether "the place exists" was saved, if the form of this place is still open. */
  function note(p, text) {
    if (dlg.open && place === p) $("rp-saved").textContent = text;
  }

  window.MReport = { open, note };
})();
