// מניקות – the ratings window: how many gave each number of hearts, then every rating by date.
(function () {
  "use strict";
  const { el, hearts, formatDate, ratingOf, countText, ownTexts } = window.M;
  const $ = id => document.getElementById(id);
  const dlg = $("ratings-dialog");
  let current = null;

  const heartsText = n => (n === 1 ? "לב אחד" : n + " לבבות");

  /** Five rows, 5 hearts first. The bar is the share of all ratings. */
  function histogram(rows) {
    return el("ul", { class: "rate-hist" }, [5, 4, 3, 2, 1].map(n => {
      const count = rows.filter(r => r.rating === n).length;
      return el("li", {}, [
        el("span", { class: "visually-hidden", text: heartsText(n) + ": " + countText(count, "דירוג אחד", "דירוגים") }),
        el("span", { class: "hist-label", attrs: { "aria-hidden": "true" } }, [n + " ", el("span", { class: "card-heart", text: "♥" })]),
        el("span", { class: "hist-track", attrs: { "aria-hidden": "true" } }, [
          count ? el("span", { class: "hist-bar", attrs: { style: "width:" + count / rows.length * 100 + "%" } }) : null]),
        el("span", { class: "hist-count", attrs: { "aria-hidden": "true" }, text: count })
      ]);
    }));
  }

  function draw(p, rows) {
    const rate = ratingOf(p);
    $("ratings-summary").textContent = "ממוצע " + rate.avg.toFixed(1) + " מתוך 5 · " + countText(rate.count, "דירוג אחד", "דירוגים");
    $("ratings-body").replaceChildren(
      histogram(rows),
      rows.length < rate.count
        ? el("p", { class: "hint", text: "מוצגים כאן " + rows.length + " מתוך " + rate.count + " דירוגים." }) : "",
      el("ul", { class: "rate-list" }, rows.map(r => el("li", {}, [
        el("p", { class: "rate-line" }, [
          el("span", { class: "hearts", text: hearts(r.rating), attrs: { role: "img", "aria-label": heartsText(r.rating) } }),
          el("span", { class: "rate-date", text: formatDate(r.created_at) })
        ]),
        r.comment ? el("p", { class: "rate-text", text: r.comment }) : null
      ]))));
  }

  /** `live`: the place came from the database, so its other ratings can be read too. */
  async function open(p, live) {
    current = p;
    $("ratings-place").textContent = p.name;
    $("ratings-summary").textContent = "";
    $("ratings-body").replaceChildren(el("p", { class: "hint", text: "טוענת דירוגים…", attrs: { role: "status" } }));
    if (!dlg.open) dlg.showModal();
    dlg.querySelector(".sheet-close").focus();
    let rows = [];
    if (live) {
      try { rows = await window.MDB.loadRatings(p.id); } catch (e) { console.warn(e); }
    }
    if (current !== p) return; // another place was opened meanwhile
    // the rating from whoever added the place, with what she wrote
    if (hearts(p.rating)) rows = rows.concat({ rating: Number(p.rating), created_at: p.created_at, comment: ownTexts(p).join("\n") });
    draw(p, rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)));
  }

  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target.closest("[data-close]")) dlg.close();
  });

  window.MRatings = { open };
})();
