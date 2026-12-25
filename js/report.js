// מניקות – "I've been here today" form for a place that is already on the map.
// Saving it as is only updates the date of the last visit. "Tell us more" opens the
// optional part: rating, what changed and a comment.
// Ratings and yes/no changes update the place right away, with today's date.
// Free text is saved but shown only after approval (see supabase/003_place_reports.sql).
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
  let place = null, onVisit = null, onSaved = null;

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

  function showMore(on) {
    $("rp-more").hidden = !on;
    $("rp-tell").hidden = on;
    $("rp-tell").setAttribute("aria-expanded", String(on));
  }
  $("rp-tell").addEventListener("click", () => {
    showMore(true);
    form.querySelector('input[name="rating"][value="1"]').focus(); // the button is gone, so move on to the first question
  });

  /** visit(): records the visit, throws if it can't. saved({ told, hasComment }): runs after everything was saved. */
  function open(p, visit, saved) {
    place = p;
    onVisit = visit;
    onSaved = saved;
    showMore(false);
    form.reset();
    showError("");
    $("rp-place").textContent = p.name;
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
    const report = {};
    if (picked("rating")) report.rating = Number(picked("rating"));
    const comment = $("rp-comment").value.trim();
    if (comment) report.comment = comment;
    const changed = {};
    CHANGES.forEach(c => { const v = picked(c.key); if (v !== "") changed[c.key] = typed(v); });
    Object.assign(report, changed);
    const told = Object.keys(report).length > 0;
    // spam trap filled in → close quietly, send nothing
    if ($("rp-website").value) { dlg.close(); return; }

    $("rp-submit").disabled = true;
    try {
      await onVisit();
      if (told && !(await window.MDB.reportPlace(place.id, report))) throw new Error("place not found");
      dlg.close();
      onSaved({ told, hasComment: Boolean(comment) });
    } catch (err) {
      console.error(err);
      showError("השליחה לא הצליחה. בדקו את החיבור לאינטרנט ונסו שוב.");
      $("rp-submit").disabled = false;
    }
  });

  window.MReport = { open };
})();
