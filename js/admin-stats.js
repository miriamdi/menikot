// מניקות – the statistics tab of the admin page. The numbers come from admin_stats()
// (supabase/010_site_stats.sql), which answers only the admin.
(function () {
  "use strict";
  const { el, formatDate, rankList, statTile, columnChart } = window.M;
  const PERIODS = [[7, "שבוע"], [30, "30 יום"], [84, "12 שבועות"]];
  const WEEKDAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
  let period = 30;

  const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
  const percent = (part, all) => (all ? Math.round(part / all * 100) + "%" : "–");
  const shortDate = day => { const [, m, d] = day.split("-"); return Number(d) + "." + Number(m); };
  const weekday = day => new Date(day + "T12:00:00Z").getUTCDay();

  /** One point per day, or per week when the period is long. */
  function perDay(days, key) {
    const step = days.length > 31 ? 7 : 1, out = [];
    for (let i = 0; i < days.length; i += step) {
      const part = days.slice(i, i + step);
      out.push({ label: step > 1 ? "שבוע מ-" + shortDate(part[0].day) : shortDate(part[0].day), value: sum(part, key) });
    }
    return out;
  }

  function byWeekday(days, since) {
    const rows = WEEKDAYS.map((name, i) => {
      const same = days.filter(d => since && d.day >= since && weekday(d.day) === i);
      return { name, value: same.length ? Math.round(sum(same, "visits") / same.length * 10) / 10 : 0 };
    });
    const max = Math.max(...rows.map(r => r.value));
    return rows.map(r => ({ name: r.name, value: r.value, part: max ? r.value / max : 0 }));
  }

  const TABLE = [["day", "יום"], ["visits", "ביקורים"], ["new_visitors", "חדשות"], ["phones", "מהטלפון"], ["opens", "כניסות"],
    ["views", "צפיות"], ["ratings", "דירוגים"], ["comments", "תגובות"], ["places", "חדרי הנקה"], ["photos", "תמונות"]];
  function table(days) {
    return el("details", { class: "admin-item" }, [
      el("summary", { text: "כל המספרים לפי יום" }),
      el("div", { class: "stats-scroll", attrs: { tabindex: "0", role: "region", "aria-label": "טבלה לפי יום" } }, [
        el("table", { class: "stats-table" }, [
          el("thead", {}, [el("tr", {}, TABLE.map(c => el("th", { text: c[1], attrs: { scope: "col" } })))]),
          el("tbody", {}, days.slice().reverse().map(d => el("tr", {}, TABLE.map((c, i) =>
            i ? el("td", { text: d[c[0]] }) : el("th", { text: shortDate(d.day), attrs: { scope: "row" } })))))
        ])
      ])
    ]);
  }

  function draw(s) {
    const days = s.days, visits = sum(days, "visits"), today = days[days.length - 1];
    return [
      el("p", { class: "stats-note", text: s.counting_since
        ? "ביקורים נספרים מ-" + formatDate(s.counting_since) + ", פעם ביום לכל דפדפן. הדפדפן שלך לא נספר."
        : "עוד לא נספרו ביקורים. הספירה פועלת רק באתר הראשי, לא באתר הניסיון." }),
      el("div", { class: "stat-tiles" }, [
        statTile("ביקורים היום", today.visits),
        statTile("ביקורים בתקופה", visits),
        statTile("מבקרות חדשות", sum(days, "new_visitors")),
        statTile("מהטלפון", percent(sum(days, "phones"), visits)),
        statTile("כניסות לאתר", sum(days, "opens")),
        statTile("צפיות בחדרי הנקה", sum(days, "views"))
      ]),
      columnChart(days.length > 31 ? "ביקורים לפי שבוע" : "ביקורים לפי יום", perDay(days, "visits"), "ביקורים"),
      el("section", {}, [el("h2", { text: "ממוצע ביקורים לפי יום בשבוע" }), rankList(byWeekday(days, s.counting_since), true)]),
      columnChart("ביקורים לפי שעה", s.hours.map((value, h) => ({ label: String(h).padStart(2, "0") + ":00", value })), "ביקורים"),
      s.top_places.length ? el("section", {}, [el("h2", { text: "הכי נצפים בתקופה" }),
        rankList(s.top_places.slice(0, 5).map(p => ({ name: p.name, note: p.city, value: p.views, part: p.views / s.top_places[0].views })))]) : null,
      el("section", {}, [el("h2", { text: "מה נשלח בתקופה" }), el("div", { class: "stat-tiles" }, [
        statTile("דירוגים", sum(days, "ratings")),
        statTile("תגובות", sum(days, "comments")),
        statTile("חדרי הנקה חדשים", sum(days, "places")),
        statTile("תמונות", sum(days, "photos"))
      ])]),
      table(days)
    ].filter(Boolean);
  }

  /** The whole tab. `api` is the logged-in request function of admin.js. */
  async function view(api) {
    const read = days => api("/rest/v1/rpc/admin_stats", { method: "POST", body: JSON.stringify({ p_days: days }) });
    let first;
    try {
      first = await read(period);
    } catch (e) {
      if (e.status !== 404) throw e;
      return el("p", { class: "list-empty", text: "כדי לראות סטטיסטיקה צריך להריץ ב-Supabase את הקובץ 010_site_stats.sql." });
    }
    const body = el("div", { class: "stats" }, draw(first));
    const msg = el("p", { class: "stats-note", attrs: { role: "status" } });
    const chips = PERIODS.map(([days, text]) => {
      const b = el("button", { class: "chip", text, attrs: { type: "button", "aria-pressed": String(days === period) } });
      b.addEventListener("click", async () => {
        period = days;
        chips.forEach(c => c.setAttribute("aria-pressed", String(c === b)));
        msg.textContent = "";
        try {
          const s = await read(days);
          if (period === days) body.replaceChildren(...draw(s)); // unless another period was chosen meanwhile
        } catch (e) { console.error(e); msg.textContent = "הטעינה לא הצליחה. נסי שוב."; }
      });
      return b;
    });
    return el("div", {}, [el("div", { class: "filters", attrs: { role: "group", "aria-label": "תקופה" } }, chips), msg, body]);
  }

  window.MAdminStats = { view };
})();
