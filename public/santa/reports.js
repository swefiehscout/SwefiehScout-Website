// Financial reports, the same in both admins (Christmas Eve and December days): totals only, no family
// details. Three PDFs: December days (every December day but the 24th), Christmas Eve, and the Season
// (both together). Each admin reads both sides' figures (one database) when Reports opens; it never
// changes anything. Pages are drawn with the print styles (print.css, .fr) and made into PDFs by
// Santa.downloadPdfs, the same way as the driver packages.
(function () {
  const { esc, showPages, downloadPdfs } = window.Santa;
  const TZ = "Asia/Amman";
  const ACTIVE = ["new", "confirmed", "done"];
  const METHODS = [["cash", "Cash"], ["cliq", "CliQ"], ["transfer", "Bank transfer"]];
  const ORG = window.SANTA_CONFIG?.ORG_NAME_EN || "Greek Orthodox Scouts & Guides, Swefieh";

  const todayJo = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const madeAt = () => {
    const d = new Date();
    return `${d.toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" })}, ${d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true })}`;
  };
  const num = (n) => Number(n || 0).toLocaleString("en-GB", { maximumFractionDigits: 2 });
  const jd = (n) => `${num(n)} JD`;
  const signed = (n) => (n < 0 ? `-${num(-n)} JD` : jd(n));
  const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const fmt = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  const dayRowName = (d) => fmt(d, { weekday: "short", day: "numeric", month: "short" });
  const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many || one + "s"}`;

  // ---------- Data: both sides, read only ----------
  async function rows(sb, table) {
    try { const { data, error } = await sb.from(table).select("*"); return error ? null : data || []; }
    catch (e) { return null; }
  }
  async function load(sb) {
    const [es, cars, bookings, eexp, ds, dvis, dexp] = await Promise.all(
      ["settings", "cars", "bookings", "eve_expenses", "dec_settings", "dec_visits", "dec_expenses"].map((t) => rows(sb, t)));
    const today = todayJo();
    // Christmas Eve: every booking still on (To call, Confirmed, Visited) is a visit of the night.
    let eve = null;
    const eset = es?.find((x) => x.id === 1) || es?.[0];
    if (eset && bookings) {
      const date = eset.event_date;
      const how = (b) => (b.amount == null ? "" : Number(b.amount) === 0 ? "none" : b.donation_method || b.payment_method || "cash");
      eve = {
        date, year: Number(date.slice(0, 4)),
        cars: (cars || []).slice().sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id),
        entries: bookings.filter((b) => ACTIVE.includes(b.status)).map((b) => {
          const h = how(b);
          return { day: date, car: b.car_id, kind: "home", name: b.name, done: b.status === "done", how: h, amount: h && h !== "none" ? Number(b.amount) || 0 : 0 };
        }),
        expenses: (eexp || []).map((x) => ({ day: date, car: x.car_id, amount: Number(x.amount) || 0 })),
      };
    }
    // December days: every day of the season's December except the 24th (Christmas Eve has its own).
    let dec = null;
    const dset = ds?.find((x) => x.id === 1) || ds?.[0];
    if (dset && dvis) {
      const y = dset.season_year, inDec = (d) => String(d).startsWith(`${y}-12-`) && !/-12-24$/.test(d);
      dec = {
        year: y,
        entries: dvis.filter((v) => ACTIVE.includes(v.status) && inDec(v.day)).map((v) => {
          const h = v.pay_method || "";
          return { day: v.day, car: v.car_id, kind: v.kind === "event" ? "event" : "home", name: v.name, done: v.status === "done", how: h, amount: h && h !== "none" ? Number(v.amount) || 0 : 0 };
        }),
        expenses: (dexp || []).filter((x) => inDec(x.day)).map((x) => ({ day: x.day, car: x.car_id, amount: Number(x.amount) || 0 })),
      };
    }
    return { eve, dec, today };
  }

  // ---------- Totals ----------
  // A visit with no payment recorded only counts as missing once its day has come.
  function totals(entries, expenses, today) {
    const t = { visits: entries.length, visited: 0, paid: 0, none: 0, missing: 0, upcoming: 0, donations: 0, expenses: 0,
      method: { cash: 0, cliq: 0, transfer: 0 }, home: { n: 0, amt: 0 }, event: { n: 0, amt: 0 } };
    for (const e of entries) {
      if (e.done) t.visited++;
      if (e.how === "none") t.none++;
      else if (e.how) { t.paid++; t.donations += e.amount; t.method[e.how] = (t.method[e.how] || 0) + e.amount; }
      else if (e.day <= today) t.missing++;
      else t.upcoming++;
      const k = t[e.kind]; k.n++; k.amt += e.amount;
    }
    t.expenses = expenses.reduce((n, x) => n + x.amount, 0);
    t.net = t.donations - t.expenses;
    return t;
  }
  function byDay(entries, expenses, today) {
    const days = [...new Set(entries.map((e) => e.day).concat(expenses.map((x) => x.day)))].sort();
    return days.map((d) => {
      const l = entries.filter((e) => e.day === d);
      return { day: d, t: totals(l, expenses.filter((x) => x.day === d), today), events: l.filter((e) => e.kind === "event").map((e) => e.name),
        upcoming: d > today && !l.some((e) => e.how) };
    });
  }

  // ---------- Page parts ----------
  // A plain, formal statement: letterhead, numbered sections, ruled tables, amounts in JD columns,
  // losses in brackets. One accent colour (the scouts' red) for the rules.
  const amt = (n) => (n < 0 ? `(${num(-n)})` : num(n));
  const yearOf = (D) => D.dec?.year || D.eve?.year;
  function page({ year, title, period, n, of, body }) {
    return `<section class="ds-page fr">
      ${n === 1 ? `<header class="fr-letter">
        <img class="fr-logo" src="/santa/logo.png" alt="">
        <div class="fr-org">${esc(ORG)}</div>
        <div class="fr-dept">Santa Visits ${esc(year)}</div>
      </header>
      <div class="fr-titleblock"><h1>${esc(title)}</h1><p>${esc(period)}</p></div>`
      : `<header class="fr-run"><span>${esc(title)}</span><span>continued</span></header>`}
      <div class="fr-body">${body}</div>
      <footer class="fr-foot"><span>Prepared ${esc(madeAt())}</span><span>Page ${n} of ${of}</span></footer>
    </section>`;
  }
  const sec = (no, title, note) => `<div class="fr-sec"><h3><span>${no}.</span> ${esc(title)}</h3>${note ? `<p>${esc(note)}</p>` : ""}</div>`;

  // Summary: an income statement read top to bottom. Income (by payment method), expenses, net income.
  // Each amount sits on the right with the Jordanian dinar's Arabic symbol after it: د.أ (dal, dot,
  // alif with hamza), set right to left so the letters keep their order.
  const dn = (n) => `${num(n)} <bdi class="fr-cur" dir="rtl">د.أ</bdi>`;
  // Bank transfer only shows if someone actually paid that way.
  const stmtRow = (label, value, cls = "") => `<div class="fr-line ${cls}"><span class="l">${label}</span><i></i><span class="v">${value}</span></div>`;
  const summary = (t) => `<div class="fr-stmt">
      <div class="fr-grp">Income</div>
      ${METHODS.filter(([k]) => k !== "transfer" || t.method.transfer > 0).map(([k, label]) => stmtRow(`${label} donations`, dn(t.method[k] || 0), "in")).join("")}
      ${stmtRow("Total income", dn(t.donations), "tot")}
      <div class="fr-grp">Expenses</div>
      ${stmtRow("Total expenses", `(${dn(t.expenses)})`, "in")}
      ${stmtRow("Net income", t.net < 0 ? `(${dn(-t.net)})` : dn(t.net), "net")}
    </div>`;
  // Donations by type: home visits and events (totals only, no event names).
  const byType = (t) => {
    return `<table class="fr-tbl"><thead><tr><th>Type</th><th class="n">Number</th><th class="n">Donations (JD)</th><th class="n">Share</th></tr></thead><tbody>
      <tr><td>Home visits</td><td class="n">${num(t.home.n)}</td><td class="n">${num(t.home.amt)}</td><td class="n">${pct(t.home.amt, t.donations)}%</td></tr>
      <tr><td>Events</td><td class="n">${num(t.event.n)}</td><td class="n">${num(t.event.amt)}</td><td class="n">${pct(t.event.amt, t.donations)}%</td></tr>
      </tbody><tfoot><tr><td>Total</td><td class="n">${num(t.visits)}</td><td class="n">${num(t.donations)}</td><td class="n">100%</td></tr></tfoot></table>`;
  };

  // Net income by day: a bar for each day of December (1 to 31). The 24th is Christmas Eve: shown in the
  // accent colour in the Season report, left empty (marked Eve) in the December report.
  function chart(year, days, eveMode) {
    const map = new Map(days.map((x) => [x.day, x]));
    const all = Array.from({ length: 31 }, (_, i) => `${year}-12-${String(i + 1).padStart(2, "0")}`);
    const vals = days.filter((x) => !x.upcoming).map((x) => x.t.net);
    let hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
    const raw = (hi - lo) / 4 || 1, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    hi = Math.ceil(hi / step) * step; lo = Math.floor(lo / step) * step;
    if (hi === lo) hi = step;
    const H = 135, y = (v) => ((hi - v) / (hi - lo)) * H, zero = y(0);
    const ticks = []; for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);
    return `<div class="fr-chart">
        <div class="fr-axis" style="height:${H}px">${ticks.map((v) => `<span style="top:${y(v)}px">${amt(v)}</span>`).join("")}</div>
        <div class="fr-plot" style="height:${H}px">
          ${ticks.map((v) => `<i class="fr-grid${v === 0 ? " zero" : ""}" style="top:${y(v)}px"></i>`).join("")}
          <div class="fr-cols">${all.map((d) => {
            const x = map.get(d), eve = /-12-24$/.test(d);
            if (eve && !eveMode) return `<div class="fr-col eve-off"><span class="fr-evetag">Eve</span></div>`;
            if (!x || x.upcoming) return `<div class="fr-col"></div>`;
            const v = x.t.net, top = v >= 0 ? y(v) : zero, h = Math.max(1.5, Math.abs(y(v) - zero));
            return `<div class="fr-col"><i class="fr-b${v < 0 ? " neg" : ""}${eve ? " eve" : ""}" style="top:${top}px;height:${h}px"></i></div>`;
          }).join("")}</div>
        </div>
        <div class="fr-days">${all.map((d) => `<span>${Number(d.slice(8))}</span>`).join("")}</div>
      </div>
      <p class="fr-caption">Net income in JD for each day of December. ${eveMode ? "Christmas Eve (24) is shown in red. " : ""}Bars below the line are days where expenses were more than donations.</p>`;
  }
  function dayTable(days, total, opts = {}) {
    const cells = (t) => `<td class="n">${num(t.visits)}</td><td class="n">${num(t.donations)}</td><td class="n">${t.expenses ? `(${num(t.expenses)})` : "-"}</td>`;
    return `<table class="fr-tbl fr-days-tbl"><thead><tr><th>Day</th><th class="n">Visits</th><th class="n">Donations (JD)</th><th class="n">Expenses (JD)</th><th class="n">Net (JD)</th></tr></thead><tbody>
      ${days.length ? days.map((x) => {
        const eve = opts.eveDate && x.day === opts.eveDate;
        return `<tr class="${x.upcoming ? "up" : ""}${eve ? " eve" : ""}"><td>${esc(dayRowName(x.day))}${eve ? `, Christmas Eve` : ""}${x.events.length ? ` <span class="fr-evtag">incl. event${x.events.length > 1 ? "s" : ""}</span>` : ""}</td>
          ${x.upcoming ? `<td class="n">${num(x.t.visits)}</td><td colspan="3" class="n fr-up">Still to come</td>` : `${cells(x.t)}<td class="n b">${amt(x.t.net)}</td>`}</tr>`;
      }).join("") : `<tr><td colspan="5" class="fr-empty">No visits yet.</td></tr>`}
      </tbody><tfoot><tr><td>Total</td>${cells(total)}<td class="n b">${amt(total.net)}</td></tr></tfoot></table>`;
  }
  function carTable(eve, today) {
    const ids = [...new Set(eve.cars.filter((c) => c.active).map((c) => c.id).concat(eve.entries.map((e) => e.car).filter(Boolean)))];
    const car = (id) => eve.cars.find((c) => c.id === id) || {};
    const line = (label, t) => `<tr><td>${label}</td><td class="n">${num(t.visits)}</td><td class="n">${num(t.donations)}</td><td class="n">${t.expenses ? `(${num(t.expenses)})` : "-"}</td><td class="n b">${amt(t.net)}</td></tr>`;
    const noCar = eve.entries.filter((e) => !e.car), t = totals(eve.entries, eve.expenses, today);
    return `<table class="fr-tbl"><thead><tr><th>Car</th><th class="n">Visits</th><th class="n">Donations (JD)</th><th class="n">Expenses (JD)</th><th class="n">Net (JD)</th></tr></thead><tbody>
      ${ids.map((id) => line(`${esc(car(id).name || "Car")}${car(id).driver ? `<small class="fr-ev">Driver: ${esc(car(id).driver)}</small>` : ""}`,
        totals(eve.entries.filter((e) => e.car === id), eve.expenses.filter((x) => x.car === id), today))).join("")}
      ${noCar.length ? line("No car yet", totals(noCar, [], today)) : ""}
      </tbody><tfoot>${line("Total", t)}</tfoot></table>`;
  }

  // ---------- The three reports ----------
  function decReport(D) {
    const { dec, today } = D, t = totals(dec.entries, dec.expenses, today), days = byDay(dec.entries, dec.expenses, today);
    const head = { year: dec.year, title: "Financial Report: December Days", period: `1 to 31 December ${dec.year}, excluding Christmas Eve (24 December)`, of: 2 };
    return page({ ...head, n: 1, body: `${sec(1, "Summary")}${summary(t)}
        ${sec(2, "Donations by type")}${byType(t)}
        ${sec(3, "Net income by day")}${chart(dec.year, days, false)}` })
      + page({ ...head, n: 2, body: `${sec(4, "Daily breakdown")}${dayTable(days, t)}` });
  }
  function eveReport(D) {
    const { eve, today } = D, t = totals(eve.entries, eve.expenses, today);
    return page({ year: eve.year, title: "Financial Report: Christmas Eve", period: fmt(eve.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }), n: 1, of: 1,
      body: `${sec(1, "Summary")}${summary(t)}${sec(2, "By car")}${carTable(eve, today)}` });
  }
  function seasonReport(D) {
    const { eve, dec, today } = D, year = yearOf(D);
    const entries = (dec?.entries || []).concat(eve?.entries || []), expenses = (dec?.expenses || []).concat(eve?.expenses || []);
    const t = totals(entries, expenses, today), days = byDay(entries, expenses, today);
    const dt = dec ? totals(dec.entries, dec.expenses, today) : null, et = eve ? totals(eve.entries, eve.expenses, today) : null;
    const row = (label, x) => `<tr><td>${label}</td><td class="n">${num(x.visits)}</td><td class="n">${num(x.donations)}</td><td class="n">${x.expenses ? `(${num(x.expenses)})` : "-"}</td><td class="n b">${amt(x.net)}</td></tr>`;
    const parts = `<table class="fr-tbl"><thead><tr><th>Part of the season</th><th class="n">Visits</th><th class="n">Donations (JD)</th><th class="n">Expenses (JD)</th><th class="n">Net (JD)</th></tr></thead><tbody>
        ${dt ? row(`December days<small class="fr-ev">1 to 31 December, excluding the 24th</small>`, dt) : ""}${et ? row(`Christmas Eve<small class="fr-ev">24 December</small>`, et) : ""}</tbody>
        <tfoot>${row("Season total", t)}</tfoot></table>`;
    const head = { year, title: "Financial Report: Santa Season", period: `1 to 31 December ${year}, December days and Christmas Eve`, of: 2 };
    return page({ ...head, n: 1, body: `${sec(1, "Summary")}${summary(t)}
        ${sec(2, "December days and Christmas Eve")}${parts}
        ${sec(3, "Net income by day")}${chart(year, days, true)}` })
      + page({ ...head, n: 2, body: `${sec(4, "Donations by type")}${byType(t)}${sec(5, "Daily breakdown")}${dayTable(days, t, { eveDate: eve?.date })}` });
  }

  // ---------- The Reports tab ----------
  const ICON_DL = `<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>`;
  let D = null;
  const REPORTS = [
    { id: "dec", name: "December days", has: (d) => !!d.dec, build: decReport, sum: (d) => totals(d.dec.entries, d.dec.expenses, d.today),
      period: (d) => `Every December day except the 24th · 2 pages`, file: (d) => `Santa ${d.dec.year} financial report, December days` },
    { id: "eve", name: "Christmas Eve", has: (d) => !!d.eve, build: eveReport, sum: (d) => totals(d.eve.entries, d.eve.expenses, d.today),
      period: (d) => `${fmt(d.eve.date, { day: "numeric", month: "long" })} · 1 page`, file: (d) => `Santa ${d.eve.year} financial report, Christmas Eve` },
    { id: "season", name: "Season", has: (d) => !!(d.dec || d.eve), build: seasonReport,
      sum: (d) => totals((d.dec?.entries || []).concat(d.eve?.entries || []), (d.dec?.expenses || []).concat(d.eve?.expenses || []), d.today),
      period: () => `December days and Christmas Eve together · 2 pages`, file: (d) => `Santa ${d.dec?.year || d.eve?.year} financial report, Season` },
  ];

  // main: the page's <main>; ctx: { sb, overlay(kind, title, body, footer, wire), toast }.
  async function view(main, ctx) {
    main.innerHTML = `<div class="intro"><h2>Reports</h2><p>Financial reports for the season: totals by day and by car, no family details. Each one downloads as a PDF.</p></div>
      <div class="panel" id="rp-root"><p class="muted" style="margin:0">Adding up the figures…</p></div>`;
    const data = await load(ctx.sb);
    if (!document.getElementById("rp-root")) return;   // moved to another tab meanwhile
    D = data;
    const s = REPORTS[2].has(D) ? REPORTS[2].sum(D) : null;
    const root = document.getElementById("rp-root");
    if (!s) { root.innerHTML = `<p class="muted" style="margin:0">Couldn't read the figures. Check your connection and open Reports again.</p>`; return; }
    root.outerHTML = `<div class="tiles">
        <div class="tile money"><b>${jd(s.donations)}</b><span>Season donations</span></div>
        <div class="tile"><b>${jd(s.expenses)}</b><span>Season expenses</span></div>
        <div class="tile ${s.net < 0 ? "call" : "money"}"><b>${signed(s.net)}</b><span>Season net income</span></div>
        <div class="tile ${s.missing ? "call" : ""}"><b>${num(s.missing)}</b><span>${s.missing ? "Visits with no payment recorded yet" : "All payments recorded"}</span></div>
      </div>
      ${REPORTS.map((r) => {
        if (!r.has(D)) return `<div class="panel sc"><div class="sc-head"><h3>${r.name}</h3><p>Not available: its figures couldn't be read.</p></div></div>`;
        const t = r.sum(D);
        return `<div class="panel sc rp-card">
          <div class="sc-head"><h3>${r.name}</h3><p>${esc(r.period(D))}</p></div>
          <div class="rp-figs"><span>Donations <b>${jd(t.donations)}</b></span><span>Expenses <b>${jd(t.expenses)}</b></span><span>Net <b class="${t.net < 0 ? "neg" : ""}">${signed(t.net)}</b></span></div>
          <div class="sc-btns"><button class="sc-btn main" data-rp-dl="${r.id}">${ICON_DL}<span><b>Download the ${r.name} report (PDF)</b><small>Totals only, ready to share</small></span></button></div>
          <div class="sc-more"><button class="btn link" data-rp-pv="${r.id}">Preview the PDF</button></div></div>`;
      }).join("")}`;
    const go = async (r, btn) => {
      const b = btn?.querySelector("b") || btn, was = b?.textContent;
      if (btn) { btn.disabled = true; b.textContent = "Preparing…"; }
      try { await downloadPdfs([{ name: r.file(D), html: r.build(D) }], r.file(D)); ctx.toast("Downloaded."); }
      catch (err) { console.error(err); ctx.toast("Couldn't make the PDF: " + err.message); }
      if (btn) { btn.disabled = false; b.textContent = was; }
    };
    main.querySelectorAll("[data-rp-dl]").forEach((el) => (el.onclick = () => go(REPORTS.find((r) => r.id === el.dataset.rpDl), el)));
    main.querySelectorAll("[data-rp-pv]").forEach((el) => (el.onclick = () => {
      const r = REPORTS.find((x) => x.id === el.dataset.rpPv);
      ctx.overlay("modal pv", `${r.name} report`, `<div class="pv-wrap" id="pv-wrap"><p class="muted">Preparing the pages…</p></div>`,
        `<button class="btn primary" id="rp-go">Download (PDF)</button><button class="btn" id="rp-close">Close</button>`, (close) => {
          document.getElementById("rp-close").onclick = close;
          document.getElementById("rp-go").onclick = (e) => go(r, e.currentTarget);
          showPages(document.getElementById("pv-wrap"), r.build(D)).catch((err) => { console.error(err); document.getElementById("pv-wrap").innerHTML = `<p class="muted">Couldn't draw the preview: ${esc(err.message)}</p>`; });
        });
    }));
  }

  window.SantaReports = { view, pages: { dec: decReport, eve: eveReport, season: seasonReport } };
})();
