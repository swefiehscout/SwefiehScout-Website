// Team dashboard for Santa in December (/christmas/december-admin).
// Works like the Christmas Eve admin, one day at a time: families book a free time on /christmas/december
// (status "To call"), the team calls and marks them confirmed. Same timing rules as Christmas Eve
// (december-timing.js), with no waitlist.
(function () {
  const { cfg, normPhone, waNumber, waLink, driverText, waPreview, copyText, sheetPanel, allCarsPanel, showPages, driverSheet, downloadPdfs, crewForm, readCrew, fillCrew, carFront, esc, clock, slotLabel } = window.Santa;
  const demo = !!(window.SantaDecDemo && window.SantaDecDemo.on);
  const demoLocal = demo && window.SantaDecDemo.local;
  const sb = demo ? window.SantaDecDemo.createClient() : window.Santa.sb;
  const $ = (id) => document.getElementById(id);

  const STATUS = { new: "To call", confirmed: "Confirmed", done: "Visited", cancelled: "Cancelled" };
  const PAY = { cash: "Cash", cliq: "CliQ", transfer: "Bank transfer", none: "Didn't pay" };
  const jd = (n) => `${Number(n || 0).toLocaleString("en-GB", { maximumFractionDigits: 2 })} JD`;
  const paidText = (v) => (v.status === "cancelled" ? "" : v.pay_method === "none" ? "Didn't pay" : v.pay_method ? `${jd(v.amount)} · ${PAY[v.pay_method]}` : "");
  const ACTIVE = ["new", "confirmed", "done"];
  const KIND = { home: "Home", event: "Event" };
  const TZ = "Asia/Amman";
  const ORG = cfg.ORG_NAME_EN || "the Orthodox Scouts";

  const S = {
    me: "", isOwner: false, team: [], tab: "calendar", day: null,
    settings: null, days: [], cars: [], dayCars: [], dayAreas: [], expenses: [], overrides: [], visits: [], areas: [],
    dayCar: null, sheetDay: null, sheetCar: null, filter: "all", search: "", moving: null,
    log: null, logMore: false, logQ: "", pendingRender: false,
  };
  const T = window.SantaDecTiming(() => ({ settings: S.settings, days: S.days, cars: S.cars,
    dayCars: S.dayCars, overrides: S.overrides, visits: S.visits }));

  // ---------- Small helpers ----------
  const hhmm = (v) => (v ? String(v).slice(0, 5) : "");
  const tmin = (t) => T.min(t);
  const fromMin = (m) => T.hm(m);
  const tclock = (t) => (t ? clock(hhmm(t)) : "");
  const shortClock = (t) => tclock(t).replace(/\s?(AM|PM)$/i, "");
  const label = (t) => slotLabel(hhmm(t), S.settings.slot_minutes);
  const slotOf = (t) => { const m = tmin(t), a = T.slotList(S.day || "")[0] || 0, st = S.settings.slot_minutes; return fromMin(m - ((m - a) % st + st) % st); };
  const fmt = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  const dayLong = (d) => fmt(d, { weekday: "long", day: "numeric", month: "long" });
  const dayShort = (d) => fmt(d, { weekday: "short", day: "numeric", month: "short" });
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dayNum = (d) => Math.round(Date.parse(d + "T12:00:00Z") / 864e5);
  const todayJo = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const tomorrowJo = () => addDays(todayJo(), 1);
  const timeJo = (iso) => new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
  const dateTime = (iso) => `${new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" })}, ${timeJo(iso)}`;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;

  const year = () => S.settings.season_year;
  const seasonDays = () => Array.from({ length: 31 }, (_, i) => `${year()}-12-${String(i + 1).padStart(2, "0")}`);
  const isEve = (d) => /-12-24$/.test(d);
  const visitDays = () => seasonDays().filter((d) => !isEve(d));
  const inSeason = (d) => visitDays().includes(d);
  const seasonVisits = () => S.visits.filter((v) => String(v.day).startsWith(year() + "-12-"));

  const dayRow = (d) => S.days.find((x) => x.day === d);
  // The areas a day takes (an empty list = every area), set in the day's settings.
  const dayAreas = (d) => S.dayAreas.filter((x) => x.day === d).map((x) => x.area_id);
  const takesArea = (d, id) => { const l = dayAreas(d); return !l.length || l.includes(Number(id)); };
  const areaNote = (d, id) => (id && !takesArea(d, id) ? `${dayShort(d)} only takes ${dayAreas(d).map(areaName).join(", ")}. You can still save it.` : "");
  function dayInfo(d) {
    const x = dayRow(d) || {}, s = S.settings;
    return { open: x.open ?? true, start: hhmm(s.start_time), end: hhmm(s.end_time) };
  }
  const carsOn = (d) => T.runningCars(d);
  const isMulti = (d) => T.isMulti(d);
  const carById = (id) => S.cars.find((c) => c.id === id);
  const carName = (id) => carById(id)?.name || "No car";
  const areaById = (id) => S.areas.find((a) => a.id === id);
  const areaName = (id) => areaById(id)?.name_en || "No area";
  const visitById = (id) => S.visits.find((v) => v.id === id);
  const visitsOn = (d) => S.visits.filter((v) => v.day === d);
  const booked = (d) => visitsOn(d).filter((v) => ACTIVE.includes(v.status));
  const sortKey = (v) => (v.visit_time ? tmin(v.visit_time) : 9999);
  const byTime = (a, b) => sortKey(a) - sortKey(b) || String(a.created_at).localeCompare(String(b.created_at));
  const whenText = (v) => v.visit_time ? tclock(v.visit_time) + (v.until_time ? ` to ${tclock(v.until_time)}` : "") : "No time";
  const kindTag = (v) => (v.kind === "event" ? `<span class="tag event">Event</span>` : "");
  const mapsLink = (v) => (/^https?:\/\//i.test(String(v.maps_link || "").trim()) ? String(v.maps_link).trim() : "");
  const noMapTag = `<span class="tag warn">No location yet, call the family</span>`;
  const sortAreas = () => S.areas.sort((a, b) => a.name_en === "Other" ? 1 : b.name_en === "Other" ? -1 : a.name_en.localeCompare(b.name_en, "en", { numeric: true }));
  const areaOptions = (sel) => `<option value="">Choose area</option>` + sortAreas().filter((a) => a.active || a.id === sel)
    .map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.name_en)}</option>`).join("");
  const dayOptions = (sel) => visitDays().map((d) => {
    const i = dayInfo(d), t = T.dayTotals(d);
    return `<option value="${d}" ${d === sel ? "selected" : ""}>${esc(dayShort(d))} · ${i.open ? `${booked(d).length} booked, ${t.free} free` : "not running"}</option>`;
  }).join("");
  // The cars running on this day. A booking always has one: if its car isn't running that day,
  // the car with the most room at its time is chosen (else the first car).
  const carOptions = (d, sel, at, area) => {
    const cs = carsOn(d);
    const pick = cs.some((c) => c.id === sel) ? sel : (at && T.homeLane(d, tmin(at), area)) || cs[0]?.id;
    return cs.map((c) => `<option value="${c.id}" ${c.id === pick ? "selected" : ""}>${esc(c.name)}${c.driver ? " · " + esc(c.driver) : ""}</option>`).join("");
  };
  // Times on a day for a car, marked free or full for this visit.
  const slotOptions = (d, key, sel, ignoreId) => `<option value="">No time</option>` + T.slotList(d).map((m) => {
    const t = fromMin(m), f = key === "none" ? 1 : T.free(d, key, m, ignoreId);
    const why = f > 0 ? "" : !T.laneWorks(d, key, m) ? " · car not working" : T.override(d, key, m)?.blocked ? " · blocked" : " · full";
    return `<option value="${t}" ${hhmm(sel) === t ? "selected" : ""}>${esc(label(t))}${why}</option>`;
  }).join("") + (sel && !T.slotList(d).includes(tmin(sel)) ? `<option value="${hhmm(sel)}" selected>${esc(tclock(sel))}</option>` : "");

  // Places used beyond what a car has at a time (like Christmas Eve's "over" spots).
  function overCells(d) {
    const out = [];
    for (const l of T.lanes(d)) for (const m of T.slotList(d)) {
      const used = T.usedIn(d, l.key, m), cap = T.capacity(d, l.key, m);
      if (used.length > cap) out.push({ key: l.key, m, used, cap });
    }
    return out;
  }
  function warnings(d) {
    const w = [], multi = isMulti(d), info = dayInfo(d), live = visitsOn(d).filter((v) => v.status !== "cancelled");
    const seen = new Set();
    for (const o of overCells(d)) {
      const sig = o.used.map((v) => v.id).sort().join();
      if (seen.has(sig)) continue;
      seen.add(sig);
      const where = multi ? `${carName(o.key)} at ${tclock(fromMin(o.m))}` : `At ${tclock(fromMin(o.m))}`;
      w.push(o.cap === 0 ? `${where} is blocked or outside the car's hours, but has ${o.used.map((v) => v.name).join(" and ")}.`
        : `${where} has ${o.used.length} visits (${o.used.map((v) => v.name).join(", ")}) but room for ${o.cap}.`);
    }
    if (multi) {
      const un = live.filter((v) => ACTIVE.includes(v.status) && T.laneOf(v) === "none");
      if (un.length) w.push(`${plural(un.length, "booking")} with no car yet: ${un.map((v) => v.name).join(", ")}.`);
    }
    const noTime = live.filter((v) => ACTIVE.includes(v.status) && !v.visit_time);
    if (noTime.length) w.push(`No time yet for ${noTime.map((v) => v.name).join(", ")}.`);
    if (!info.open && live.length) w.push(`This day is set to not running, but it has ${plural(live.length, "booking")}.`);
    const noMap = live.filter((v) => v.status !== "done" && !mapsLink(v));
    const away = live.filter((v) => v.area_id && !takesArea(d, v.area_id));
    if (away.length) w.push(`${away.length === 1 ? `${away[0].name} is` : `${away.length} bookings are`} from an area this day doesn't take (tagged in Bookings).`);
    if (noMap.length) w.push(`${noMap.length === 1 ? `${noMap[0].name} has` : `${noMap.length} families have`} no location yet (tagged in Bookings).`);
    if (d < todayJo()) {
      const open = live.filter((v) => v.status === "new");
      if (open.length) w.push(`${open.map((v) => v.name).join(", ")} still ${open.length === 1 ? "says" : "say"} To call, but the day has passed.`);
    }
    return w;
  }

  // What needs a check on each booking, as short tags (shown on the booking, with a "Needs a check"
  // filter and a dot on the calendar). Days that have passed only flag families still on To call.
  function flagMap() {
    const today = todayJo(), m = new Map();
    const add = (v, t) => { const l = m.get(v.id) || []; if (!l.includes(t)) l.push(t); m.set(v.id, l); };
    for (const d of visitDays()) {
      const live = visitsOn(d).filter((v) => v.status !== "cancelled");
      if (d < today) { live.filter((v) => v.status === "new").forEach((v) => add(v, "Day has passed")); continue; }
      const multi = isMulti(d), info = dayInfo(d);
      for (const o of overCells(d)) o.used.forEach((v) => add(v, o.cap === 0 ? "Outside hours" : "Double booked"));
      for (const v of live) {
        if (!info.open) add(v, "Day not running");
        if (ACTIVE.includes(v.status) && !v.visit_time) add(v, "No time");
        if (multi && ACTIVE.includes(v.status) && v.visit_time && T.laneOf(v) === "none") add(v, "No car");
        if (v.status !== "done" && !mapsLink(v)) add(v, "No location");
        if (v.area_id && !takesArea(d, v.area_id)) add(v, "Area not on this day");
      }
    }
    return m;
  }
  const flagTags = (l) => (l || []).map((t) => `<span class="tag warn">${esc(t)}</span>`).join("");

  // ---------- Toast with undo ----------
  let toastTimer, undoFn = null;
  function toast(msg, undo) {
    $("toast-text").textContent = msg;
    undoFn = undo || null;
    $("toast-undo").hidden = !undo;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; undoFn = null; }, undo ? 9000 : 3000);
  }
  $("toast-undo").onclick = async () => {
    const fn = undoFn; undoFn = null; $("toast").hidden = true;
    if (fn && (await fn()) !== false) toast("Undone");
  };

  // ---------- Data ----------
  async function loadAll() {
    const r = await Promise.all([
      sb.from("dec_settings").select("*").eq("id", 1).single(),
      sb.from("dec_days").select("*"),
      sb.from("dec_cars").select("*").order("sort").order("id"),
      sb.from("dec_visits").select("*").order("created_at"),
      sb.from("dec_areas").select("*").order("sort").order("name_en"),
      sb.from("dec_day_cars").select("*"),
      sb.from("dec_slot_overrides").select("*"),
    ]);
    const da = await sb.from("dec_day_areas").select("*");
    S.dayAreas = da.error ? [] : da.data || [];
    // Expenses (one total per day and car). null = the table isn't in the database yet.
    const ex = await sb.from("dec_expenses").select("*");
    S.expenses = ex.error ? null : ex.data || [];
    // Each day's car details and crew, for the printed package. null = the table isn't in the database yet.
    const cr = await sb.from("dec_car_crew").select("*");
    S.crew = cr.error ? null : cr.data || [];
    const bad = r.find((x) => x.error);
    if (bad) {
      console.error(bad.error);
      const missing = /does not exist|relation|schema cache/i.test(bad.error.message || "");
      $("main").innerHTML = `<div class="panel" style="border-color:var(--call)"><h3>${missing ? "The December tables aren't in the database yet" : "Couldn't load the December data"}</h3>
        <p class="muted" style="margin:0">${missing ? "Run supabase/santa-december-schema.sql once in Supabase › SQL Editor, then refresh this page." : esc(bad.error.message)}</p></div>`;
      return false;
    }
    [S.settings, S.days, S.cars, S.visits, S.areas, S.dayCars, S.overrides] = r.map((x) => x.data || []);
    sortAreas();
    return true;
  }
  async function reloadVisits() {
    const r = await Promise.all([sb.from("dec_visits").select("*").order("created_at"), sb.from("dec_day_cars").select("*"), sb.from("dec_slot_overrides").select("*")]);
    if (r.some((x) => x.error)) return toast("Couldn't refresh. Check your connection.");
    [S.visits, S.dayCars, S.overrides] = r.map((x) => x.data || []);
    softRender();
  }
  // Don't redraw under someone who is typing.
  function softRender() {
    const a = document.activeElement;
    if (a && $("main").contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) { S.pendingRender = true; return; }
    render();
  }
  $("main").addEventListener("focusout", () => setTimeout(() => {
    const a = document.activeElement;
    if (S.pendingRender && !(a && $("main").contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName))) { S.pendingRender = false; render(); }
  }, 50));

  async function update(v, patch, quiet) {
    const { error } = await sb.from("dec_visits").update(patch).eq("id", v.id);
    if (error) { toast("Not saved: " + error.message); return false; }
    Object.assign(v, patch);
    if (!quiet) toast("Saved");
    render();
    return true;
  }
  const snapshot = (v) => ({ day: v.day, status: v.status, visit_time: v.visit_time, until_time: v.until_time, car_id: v.car_id, preferred_time: v.preferred_time });
  async function setStatus(v, status) {
    if (ACTIVE.includes(status) && !v.visit_time) { toast(`Give ${v.name} a time first.`); return openVisit(v.id); }
    // A booking becomes Visited only on the Donations page, when its payment is recorded.
    if (status === "done") { toast("Record the payment on the Donations page: that marks it Visited."); return; }
    const before = snapshot(v);
    if (await update(v, { status }, true)) toast(`${v.name}: ${STATUS[status]}`, () => update(v, before, true));
  }
  async function logEvent(action, label) {
    const { error } = await sb.from("dec_activity_log").insert({ actor: S.me, action, entity: "team", label });
    if (error) console.error("Activity log:", error.message);
  }

  // ---------- Render ----------
  function render() {
    if (!S.settings) return;
    if (S.tab !== "day") S.moving = null;
    document.body.classList.remove("fit-grid");
    document.body.classList.toggle("moving", !!S.moving);
    const sel = S.tab === "day" ? "calendar" : S.tab;
    document.querySelectorAll(".tab[data-tab]").forEach((t) => t.setAttribute("aria-selected", t.dataset.tab === sel));
    const toCall = seasonVisits().filter((v) => v.status === "new").length;
    document.querySelectorAll(".c-call").forEach((el) => { el.textContent = toCall; el.hidden = !toCall; });
    document.querySelectorAll(".bar-date").forEach((el) => (el.textContent = `1 to 31 December ${year()}`));
    const more = document.querySelector("[data-more]");
    if (more) more.setAttribute("aria-selected", ["setup", "activity", "reports"].includes(S.tab));
    renderGate();
    if (S.tab === "activity" && !S.isOwner) S.tab = "calendar";
    (({ calendar: viewCalendar, day: viewDay, bookings: viewBookings, donations: viewDonations, sheets: viewSheets, reports: viewReports, setup: viewSetup, activity: viewActivity })[S.tab] || viewCalendar)();
    // Phones: a swipeable row of buttons scrolls to show the one that's pressed.
    document.querySelectorAll(".chips").forEach((c) => { const on = c.querySelector('[aria-pressed="true"]'); if (on && c.scrollWidth > c.clientWidth) c.scrollLeft = on.offsetLeft - c.offsetLeft - (c.clientWidth - on.offsetWidth) / 2; });
  }
  const intro = (title, text) => `<div class="intro"><h2>${title}</h2>${text ? `<p>${text}</p>` : ""}</div>`;
  const go = (tab) => { S.tab = tab; render(); scrollTo(0, 0); };
  const openDay = (d) => { if (!d) return; S.day = d; S.dayCar = null; go("day"); };

  // Shared clicks on cards and buttons in the main area.
  function wireCommon() {
    const m = $("main");
    m.querySelectorAll("[data-open]").forEach((el) => {
      el.onclick = (e) => { if (e.target.closest("a,button,select,input,label")) return; openVisit(el.dataset.open); };
      el.onkeydown = (e) => { if (e.key === "Enter" && e.target === el) openVisit(el.dataset.open); };
    });
    m.querySelectorAll("[data-confirm]").forEach((el) => (el.onclick = (e) => { e.stopPropagation(); setStatus(visitById(el.dataset.confirm), "confirmed"); }));
    m.querySelectorAll("[data-filter]").forEach((el) => (el.onclick = () => { S.filter = el.dataset.filter; S.tab = "bookings"; render(); }));
    m.querySelectorAll("[data-cancel]").forEach((el) => (el.onclick = () => setStatus(visitById(el.dataset.cancel), "cancelled")));
    m.querySelectorAll("[data-go]").forEach((el) => (el.onclick = () => go(el.dataset.go)));
    m.querySelectorAll("[data-day]").forEach((el) => (el.onclick = () => openDay(el.dataset.day)));
  }

  // ===== Calendar (home) =====
  function dayStats(d) {
    const vs = visitsOn(d), info = dayInfo(d), t = T.dayTotals(d), n = booked(d).length;
    return {
      info, n, free: t.free, places: t.places, cars: carsOn(d).length,
      conf: vs.filter((v) => v.status === "confirmed").length,
      call: vs.filter((v) => v.status === "new").length,
      done: vs.filter((v) => v.status === "done").length,
      cls: [d < todayJo() ? "past" : "", d === todayJo() ? "today" : "", !info.open ? "closed" : "", overCells(d).length ? "over" : ""].join(" "),
    };
  }
  function viewCalendar() {
    const flagged = new Set([...flagMap().keys()].map((id) => visitById(id)?.day));
    const dot = (d) => (flagged.has(d) ? `<i class="cdot" title="Something to check on this day"></i>` : "");
    const today = todayJo(), sv = seasonVisits().filter((v) => v.status !== "cancelled");
    const toCall = sv.filter((v) => v.status === "new").length;
    const upcoming = sv.filter((v) => ACTIVE.includes(v.status) && v.day >= today).length;
    const done = sv.filter((v) => v.status === "done").length;
    const events = sv.filter((v) => v.kind === "event").length;
    const days = seasonDays(), earlier = days.filter((d) => d < today);
    const lead = new Date(days[0] + "T12:00:00Z").getUTCDay();   // Sunday first
    const wd = (d) => fmt(d, { weekday: "short" });
    // Inside the cutoff (families can't book online, only by phone): a small phone icon by the day number.
    const PHONE_ICON = `<svg class="dphone" viewBox="0 0 24 24" role="img" aria-label="Phone only"><title>Phone only: online booking has closed for this day</title><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>`;
    const phoneOnly = (d, s) => (s.info.open && d >= today && dayNum(d) - dayNum(today) < S.settings.cutoff_days
      ? PHONE_ICON : "");
    // One clear badge per day: not running, full, last place, or only some areas.
    const badge = (d, s) => {
      if (!s.info.open) return `<span class="db mute">Not running</span>`;
      if (d < today) return "";
      if (s.free === 0) return `<span class="db full">Full</span>`;
      if (s.free <= 2) return `<span class="db few">${s.free === 1 ? "1 place left" : "2 places left"}</span>`;
      if (dayAreas(d).length) return `<span class="db area" title="${esc(dayAreas(d).map(areaName).join(", "))}">Some areas</span>`;
      return "";
    };
    // Friday and Saturday (the weekend in Jordan) get a soft tint.
    // Days with bookings: the count stands out as a green tag (grey once the day has passed).
    const booked = (t) => (t ? `<b class="dbk">${t}</b>` : "");
    const wk = (d) => ([5, 6].includes(new Date(d + "T12:00:00Z").getUTCDay()) ? " wknd" : "");
    const cell = (d) => {
      const n = Number(d.slice(8));
      if (isEve(d)) return `<a class="dcell eve" href="/christmas/admin"><span class="dh"><span class="dn">${n}</span></span><span class="eve-t">Christmas Eve</span><span class="eve-s">Its own admin ›</span></a>`;
      const s = dayStats(d), past = d < today;
      if (d.endsWith("-12-25")) return `<button class="dcell xmas" data-day="${d}" aria-label="${esc(dayLong(d))}, Christmas Day: ${s.info.open ? `${s.n} booked, ${s.free} free` : "not running"}">
        <span class="dh"><span class="dn">${n}</span><span class="star" aria-hidden="true">✦</span></span>
        <span class="eve-t">Christmas Day</span>
        <span class="eve-s">${s.info.open ? `${s.n} booked · ${s.free} free` : "No visits"}</span></button>`;
      const main = !s.info.open ? "" : past ? (s.done ? `${s.done} visited` : "") : s.n ? `${s.n} booked` : "";
      return `<button class="dcell ${s.cls}${wk(d)}${main ? " has" : ""}" data-day="${d}" aria-label="${esc(dayLong(d))}: ${s.n} booked, ${s.free} free">
        <span class="dh"><span class="dn">${n}${dot(d)}${phoneOnly(d, s)}</span>${badge(d, s)}</span>
        <span class="dinfo">${booked(main)}${s.info.open && !past ? `<span>${s.free} free</span>` : ""}</span></button>`;
    };
    const row = (d) => {
      const n = Number(d.slice(8));
      if (isEve(d)) return `<a class="drow eve" href="/christmas/admin"><span class="dd"><b>${n}</b><span>${wd(d)}</span></span><span class="info"><b>Christmas Eve</b><span>Its own admin ›</span></span><span></span></a>`;
      const s = dayStats(d), past = d < today;
      if (d.endsWith("-12-25")) return `<button class="drow xmas" data-day="${d}"><span class="dd"><b>${n}</b><span>${wd(d)}</span></span>
        <span class="info"><b>Christmas Day <span class="star" aria-hidden="true">✦</span></b><span>${s.info.open ? `${s.n} booked · ${s.free} free` : "No visits"}</span></span><span></span></button>`;
      const main = !s.info.open ? "Not running" : past ? (s.done ? `${s.done} visited` : "No visits") : s.n ? `${s.n} booked` : "No bookings yet";
      const has = s.info.open && (past ? s.done : s.n);
      return `<button class="drow ${s.cls}${wk(d)}${has ? " has" : ""}" data-day="${d}"><span class="dd"><b>${n}${dot(d)}</b><span>${wd(d)}</span></span>
        <span class="info"><span class="dinfo">${has ? booked(main) : `<span>${main}</span>`}${s.info.open && !past ? `<span>${s.free} free</span>` : ""}</span></span>
        <span class="lim">${phoneOnly(d, s)}${s.info.open ? badge(d, s) : ""}</span></button>`;
    };
    $("main").innerHTML = intro(`December ${year()}`, `Every day at a glance. Tap a day to open its schedule and settings. ${PHONE_ICON} means it's too close to book online, so families book by phone.`) + `
      <div class="tiles">
        <button class="tile call" data-filter="new"><b>${toCall}</b><span>Families to call and confirm</span></button>
        <button class="tile" data-go="bookings"><b>${upcoming}</b><span>Visits booked from today</span></button>
        <button class="tile" data-filter="done"><b>${done}</b><span>Visited so far</span></button>
        <button class="tile wait"><b>${events}</b><span>Events (companies, schools, parties)</span></button>
      </div>
      <div class="dcal">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w, i) => `<span class="wd${i >= 5 ? " wknd" : ""}">${w}</span>`).join("")}
        ${"<span></span>".repeat(lead)}${days.map(cell).join("")}</div>
      <div class="dlist">${earlier.length ? `<details class="earlier"><summary>Earlier days (${Number(earlier[0].slice(8))} to ${Number(earlier[earlier.length - 1].slice(8))} December)</summary><div class="dlist-inner">${earlier.map(row).join("")}</div></details>` : ""}
        ${days.filter((d) => d >= today).map(row).join("")}</div>`;
    wireCommon();
  }

  // ===== Day: the same Schedule as Christmas Eve, for one day =====
  // Times down the side, the running cars across the top (one column on a one-car day).
  // Drag a family to a free spot, or drop them on another family to swap. On a phone: tap a family,
  // then tap where they should go. Tap a free spot to add a booking, block it, or allow more visits.
  const ONE_HEAD = "<span>Status</span><span>Phone</span><span>Time they asked for</span><span>Type</span><span>Location</span>";
  function scheduleHtml(d) {
    const live = visitsOn(d).filter((v) => ACTIVE.includes(v.status));
    const moving = S.moving && visitById(S.moving);
    const multi = isMulti(d), lanes = T.lanes(d), step = S.settings.slot_minutes;
    const cols = lanes.map((l) => ({ key: l.key, title: l.car ? l.car.name : "Visits", sub: l.car ? (l.car.driver || "No driver yet") : "", lane: l }));
    if (multi && live.some((v) => T.laneOf(v) === "none")) cols.unshift({ key: "none", title: "No car yet", sub: "Drag each to a car", un: true });
    const narrow = innerWidth < 820;
    // Like Christmas Eve: a phone starts on one car, but All cars can still be chosen.
    if (S.dayCar == null) S.dayCar = multi && narrow ? String(cols.find((c) => !c.un)?.key ?? cols[0].key) : "all";
    if (S.dayCar !== "all" && !cols.some((c) => String(c.key) === String(S.dayCar))) S.dayCar = "all";
    const shown = S.dayCar === "all" ? cols : cols.filter((c) => String(c.key) === String(S.dayCar));
    const one = shown.length === 1;
    const slots = T.slotList(d);
    const noTime = live.filter((v) => !v.visit_time);
    const laneOf = (v) => T.laneOf(v);
    // A family sits in the slot its time falls in; an event also keeps the following slots of its car busy.
    const startsIn = (key, m) => live.filter((v) => v.visit_time && laneOf(v) === key && tmin(v.visit_time) >= m && tmin(v.visit_time) < m + step).sort(byTime);
    const busyBy = (key, m) => key !== "none" && live.find((v) => v.visit_time && v.until_time && laneOf(v) === key && tmin(v.visit_time) < m && tmin(v.until_time) > m);
    const askedOther = (v) => v.visit_time && v.preferred_time && hhmm(v.visit_time) !== hhmm(v.preferred_time);
    const fam = (v) => {
      const moved = askedOther(v), off = v.visit_time && (tmin(v.visit_time) - slots[0]) % step !== 0;
      const sub = [off ? shortClock(v.visit_time) : "", v.until_time ? `to ${shortClock(v.until_time)}` : "", moved ? `<em class="asked">Asked ${esc(shortClock(v.preferred_time))}</em>` : "", esc(areaName(v.area_id))].filter(Boolean).join(" · ");
      return `<button class="fam ${v.status}${moved ? " moved" : ""}${v.kind === "event" ? " event" : ""}${S.moving === v.id ? " selected" : ""}" draggable="true" data-fam="${v.id}"
        title="${esc([`${v.name} · ${STATUS[v.status]}`, v.notes && "Notes: " + v.notes, v.team_notes && "Team notes: " + v.team_notes].filter(Boolean).join("\n"))}">
        <b>${esc(one ? v.name : v.name.replace(/\s+family$/i, ""))}</b><span>${sub}</span>${one ? oneCols(v) : ""}</button>`;
    };
    const oneCols = (v) => `<i class="x st-${v.status}">${STATUS[v.status]}</i><i class="x num">${esc(v.phone)}</i>`
      + `<i class="x${askedOther(v) ? " warn" : ""}">${v.preferred_time ? esc(tclock(v.preferred_time)) : "-"}</i>`
      + `<i class="x">${v.kind === "event" ? "Event" : "Home"}</i>`
      + `<i class="x${mapsLink(v) ? "" : " warn"}">${mapsLink(v) ? "Maps link" : "No location"}</i>`;
    const cell = (c, m) => {
      const t = fromMin(m);
      if (c.key === "none") {
        const list = startsIn("none", m);
        return `<td data-car="none" data-slot="${t}"><div class="cellbox">${list.map(fam).join("")}</div></td>`;
      }
      const list = startsIn(c.key, m), busy = busyBy(c.key, m), o = T.override(d, c.key, m);
      const works = T.laneWorks(d, c.key, m), cap = T.capacity(d, c.key, m);
      const freeHere = T.free(d, c.key, m, moving?.id);
      const canDrop = moving && freeHere > 0 && !(laneOf(moving) === c.key && moving.visit_time && slotOf(moving.visit_time) === t);
      const cls = [o?.blocked ? "blocked" : "", T.usedIn(d, c.key, m).length > cap ? "over" : "", canDrop ? "can-drop" : "", busy ? "busy" : ""].join(" ");
      if (!works && !list.length) return `<td class="off" data-car="${c.key}" data-slot="${t}"><div class="cellbox"><button class="slotbtn" data-cell="${c.key}|${t}" title="Outside ${esc(c.title)}'s hours">Not working</button></div></td>`;
      const spot = o?.blocked ? `<button class="slotbtn" data-cell="${c.key}|${t}">Blocked</button>`
        : busy && !canDrop ? `<button class="slotbtn busy" data-fam-open="${busy.id}">↳ ${esc(busy.name.replace(/\s+family$/i, ""))}</button>`
        : T.free(d, c.key, m) > 0 || canDrop ? `<button class="slotbtn" data-cell="${c.key}|${t}" aria-label="Free: ${esc(c.title)} at ${esc(tclock(t))}">+</button>` : "";
      return `<td class="${cls}" data-car="${c.key}" data-slot="${t}"><div class="cellbox">${list.map(fam).join("")}${spot}</div></td>`;
    };
    const count = (key) => live.filter((v) => laneOf(v) === key).length;
    const chips = multi ? `<div class="chips"><button class="chip" data-view="all" aria-pressed="${S.dayCar === "all"}">All cars</button>
      ${cols.map((c) => `<button class="chip" data-view="${c.key}" aria-pressed="${String(S.dayCar) === String(c.key)}">${esc(c.title)}<span class="n">${count(c.key)}</span></button>`).join("")}</div>` : "";
    const legend = `<div class="legend"><span><i style="background:var(--call-soft);border-left:3px solid var(--call)"></i>To call</span><span><i style="background:var(--ok-soft);border-left:3px solid var(--ok)"></i>Confirmed</span><span><i style="background:var(--done-soft);border-left:3px solid var(--done)"></i>Visited</span><span><i style="border:1px dashed #bbb"></i>Free</span><span><i style="background:#ebe6e2"></i>Blocked</span><span><i class="dot asked"></i>Asked for another time</span></div>`;
    const bar = moving ? `<div class="moving-bar"><b>Moving ${esc(moving.name)}</b><span>Tap a green spot, or another family to swap.</span><button class="btn small" id="cancel-move">Cancel</button></div>` : "";
    const noTimeBox = noTime.length ? `<div class="panel warnbox"><h3>No time yet</h3><div class="row">${noTime.map((v) => `<button class="fam ${v.status}" data-fam="${v.id}" draggable="true" style="width:auto"><b>${esc(v.name)}</b><span>${esc(areaName(v.area_id))}</span></button>`).join("")}</div></div>` : "";
    return `<div class="row">${chips}${legend}</div>${bar}${noTimeBox}
      <div class="grid-wrap day-grid"><table class="grid${one ? " one" : ""}" style="--unit:38px"><thead><tr><th class="time">Time</th>${shown.map((c) =>
        `<th><div class="one-head"><div>${esc(c.title)}<small>${esc([c.sub, plural(count(c.key), "visit")].filter(Boolean).join(" · "))}${c.lane && (c.lane.a !== T.dayHours(d).a || c.lane.z !== T.dayHours(d).z) ? ` · ${esc(shortClock(fromMin(c.lane.a)))} to ${esc(shortClock(fromMin(c.lane.z)))}` : ""}</small></div>${one ? ONE_HEAD : ""}</div></th>`).join("")}</tr></thead>
        <tbody>${slots.map((m) => `<tr><th class="time num">${esc(tclock(fromMin(m)))}</th>${shown.map((c) => cell(c, m)).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  function wireSchedule(d) {
    const m = $("main");
    m.querySelectorAll("[data-view]").forEach((el) => (el.onclick = () => { S.dayCar = el.dataset.view; render(); }));
    if ($("cancel-move")) $("cancel-move").onclick = () => { S.moving = null; render(); };
    m.querySelectorAll("[data-fam-open]").forEach((el) => (el.onclick = () => famMenu(visitById(el.dataset.famOpen))));
    m.querySelectorAll(".fam").forEach((el) => {
      el.onclick = () => {
        const v = visitById(el.dataset.fam);
        if (S.moving && S.moving !== v.id) return swapVisits(visitById(S.moving), v);
        if (S.moving === v.id) { S.moving = null; return render(); }
        famMenu(v);
      };
      el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", el.dataset.fam); e.dataTransfer.effectAllowed = "move"; });
      el.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add("selected"); });
      el.addEventListener("dragleave", () => el.classList.remove("selected"));
      el.addEventListener("drop", (e) => {
        e.preventDefault(); e.stopPropagation(); el.classList.remove("selected");
        const a = visitById(e.dataTransfer.getData("text/plain")), b = visitById(el.dataset.fam);
        if (a && b && a.id !== b.id) swapVisits(a, b);
      });
    });
    m.querySelectorAll("td[data-car]").forEach((td) => {
      td.addEventListener("dragover", (e) => { e.preventDefault(); td.classList.add("drag-over"); });
      td.addEventListener("dragleave", () => td.classList.remove("drag-over"));
      td.addEventListener("drop", (e) => {
        e.preventDefault(); td.classList.remove("drag-over");
        const v = visitById(e.dataTransfer.getData("text/plain"));
        if (v) moveTo(v, td.dataset.car, td.dataset.slot);
      });
    });
    m.querySelectorAll("[data-cell]").forEach((el) => (el.onclick = () => {
      const [key, slot] = el.dataset.cell.split("|");
      if (S.moving) return moveTo(visitById(S.moving), key, slot);
      cellMenu(d, Number(key), slot);
    }));
  }
  // Is there room for this visit at this car and time (all the slots it holds)? Returns a reason, or "".
  function roomFor(v, d, key, t, until) {
    if (key === "none" || !t) return "";
    const step = S.settings.slot_minutes, a = tmin(t), z = until ? tmin(until) : a + step;
    const where = isMulti(d) ? `${carName(key)} at ` : "At ";
    for (const m of T.slotList(d)) {
      if (m + step <= a || m >= z) continue;
      if (!T.laneWorks(d, key, m)) return `${where}${tclock(fromMin(m))} is outside the car's hours.`;
      if (T.override(d, key, m)?.blocked) return `${where}${tclock(fromMin(m))} is blocked.`;
      if (T.free(d, key, m, v.id) <= 0) {
        const who = T.usedIn(d, key, m, v.id)[0];
        return `${where}${tclock(fromMin(m))} is taken${who ? ` by ${who.name}` : ""}.`;
      }
    }
    return "";
  }
  async function moveTo(v, key, t) {
    S.moving = null;
    const d = v.day;
    const car = key === "none" ? null : Number(key) === 0 ? v.car_id ?? T.carFor(d, 0) : Number(key);
    const lane = key === "none" ? "none" : Number(key);
    const until = v.until_time && v.visit_time ? fromMin(tmin(t) + tmin(v.until_time) - tmin(v.visit_time)) : null;
    const why = roomFor(v, d, lane, t, until);
    if (why) { render(); return toast(why + " Choose a free spot."); }
    const p = {};
    if (hhmm(v.visit_time) !== t) { p.visit_time = t; if (v.until_time) p.until_time = until; }
    if ((v.car_id ?? null) !== car) p.car_id = car;
    if (!Object.keys(p).length) return render();
    const before = snapshot(v);
    if (await update(v, p, true)) toast(`${v.name}: ${isMulti(d) ? carName(car) + " · " : ""}${tclock(t)}`, () => update(v, before, true));
  }
  async function swapVisits(a, b) {
    S.moving = null;
    if (a.day !== b.day) return render();
    const pa = { visit_time: b.visit_time, car_id: b.car_id }, pb = { visit_time: a.visit_time, car_id: a.car_id };
    const dur = (v) => (v.until_time && v.visit_time ? tmin(v.until_time) - tmin(v.visit_time) : null);
    if (dur(a) != null) pa.until_time = pa.visit_time ? fromMin(tmin(pa.visit_time) + dur(a)) : null;
    if (dur(b) != null) pb.until_time = pb.visit_time ? fromMin(tmin(pb.visit_time) + dur(b)) : null;
    // Check the swap leaves no overlap (each in the other's place, ignoring both).
    const ghost = (v, p) => ({ ...v, ...p });
    const keep = S.visits;
    S.visits = S.visits.map((x) => (x.id === a.id ? ghost(a, pa) : x.id === b.id ? ghost(b, pb) : x));
    const bad = overCells(a.day).some((o) => o.used.some((x) => x.id === a.id || x.id === b.id));
    S.visits = keep;
    if (bad) { render(); return toast(`${a.name} and ${b.name} can't swap: one of them wouldn't fit there.`); }
    const ba = snapshot(a), bb = snapshot(b);
    const ok = (await update(a, pa, true)) && (await update(b, pb, true));
    if (ok) toast(`Swapped ${a.name} and ${b.name}`, async () => { await update(a, ba, true); await update(b, bb, true); });
  }
  function famMenu(v) {
    modal(esc(v.name), `<div class="menu">
      <p class="muted" style="margin:0">${isMulti(v.day) ? esc(carName(v.car_id)) + " · " : ""}${esc(whenText(v))} · ${esc(areaName(v.area_id))} · <span class="pill ${v.status}">${STATUS[v.status]}</span></p>
      <button class="btn" id="m-move">Move or swap this family</button>
      <button class="btn" id="m-open">Open details</button>
      ${v.status === "new" ? `<button class="btn good" id="m-conf">Mark as confirmed</button>` : ""}
      ${["new", "confirmed"].includes(v.status) && v.visit_time ? `<button class="btn good" id="m-pay">Record payment (marks it Visited)</button>` : ""}
      ${v.visit_time && T.laneOf(v) !== "none" ? `<button class="btn" id="m-spot">Block ${isMulti(v.day) ? esc(carName(v.car_id)) + " at " : ""}${esc(shortClock(v.visit_time))}, or allow more than one family</button>` : ""}
    </div>`, "", (close) => {
      $("m-move").onclick = () => { close(); S.moving = v.id; S.day = v.day; S.tab = "day"; render(); };
      $("m-open").onclick = () => { close(); openVisit(v.id); };
      if ($("m-conf")) $("m-conf").onclick = () => { close(); setStatus(v, "confirmed"); };
      if ($("m-pay")) $("m-pay").onclick = () => { close(); payFor(v); };
      if ($("m-spot")) $("m-spot").onclick = () => { close(); cellMenu(v.day, T.laneOf(v), slotOf(v.visit_time)); };
    });
  }
  async function setOverride(d, key, t, patch) {
    const cur = T.override(d, key, tmin(t));
    const row = { day: d, car_key: key, slot_time: t, capacity: cur?.capacity ?? null, blocked: cur?.blocked ?? false, ...patch };
    const { error } = await sb.from("dec_slot_overrides").upsert(row);
    if (error) return toast("Not saved: " + error.message);
    S.overrides = S.overrides.filter((o) => !(o.day === d && Number(o.car_key) === key && tmin(o.slot_time) === tmin(t))).concat([row]);
    toast("Saved");
    render();
  }
  function cellMenu(d, key, t) {
    const lane = T.lanes(d).find((l) => l.key === key), name = lane?.car ? lane.car.name : "The car";
    const m = tmin(t), o = T.override(d, key, m), cap = o?.capacity ?? S.settings.default_capacity;
    if (!T.laneWorks(d, key, m)) {
      const later = m >= lane.z, step = S.settings.slot_minutes;
      return modal(`${esc(name)} · ${esc(label(t))}`, `<div class="menu">
        <p class="muted" style="margin:0">${esc(name)} works from ${esc(shortClock(fromMin(lane.a)))} to ${esc(shortClock(fromMin(lane.z)))}, so it has no visits at this time.</p>
        <button class="btn primary" id="c-ext">${later ? `Keep ${esc(name)} working until ${esc(tclock(fromMin(m + step)))}` : `Start ${esc(name)} at ${esc(tclock(t))}`}</button>
      </div>`, "", (close) => {
        $("c-ext").onclick = () => {
          close();
          const patch = later ? { end_time: fromMin(m + S.settings.slot_minutes) } : { start_time: t };
          if (lane.car) saveDayCar(d, lane.car.id, patch);
        };
      });
    }
    modal(`${esc(isMulti(d) ? name : dayShort(d))} · ${esc(label(t))}`, `<div class="menu">
      ${o?.blocked ? "" : `<button class="btn primary" id="c-add">Add a booking here</button>`}
      <button class="btn" id="c-block">${o?.blocked ? "Unblock this time" : "Block this time (no visits)"}</button>
      <label class="f"><span>How many visits can ${isMulti(d) ? esc(name) : "Santa"} do at this time?</span>
        <div class="row"><input type="number" min="0" id="c-cap" value="${cap}" style="width:100px"><button class="btn" id="c-cap-save">Save</button></div></label>
    </div>`, "", (close) => {
      if ($("c-add")) $("c-add").onclick = () => { close(); quickAdd({ day: d, time: t, car: key || null }); };
      $("c-block").onclick = () => { close(); setOverride(d, key, t, { blocked: !o?.blocked }); };
      $("c-cap-save").onclick = () => {
        const n = Number($("c-cap").value);
        if (isNaN(n) || n < 0) return;
        close(); setOverride(d, key, t, { capacity: n === S.settings.default_capacity ? null : n });
      };
    });
  }
  function viewDay() {
    const d = S.day;
    if (!d || !inSeason(d)) { S.tab = "calendar"; return viewCalendar(); }
    const info = dayInfo(d), cars = carsOn(d), t = T.dayTotals(d);
    const warn = warnings(d);
    const all = visitDays(), i = all.indexOf(d), prev = all[i - 1], next = all[i + 1];
    const today = todayJo();
    const row = dayRow(d) || {};
    const changed = T.dayChanged(d) || row.open === false || dayAreas(d).length > 0;
    $("main").innerHTML = `
      <div class="dayhead">
        <button class="btn small" data-go="calendar">‹ Calendar</button>
        <h2>${esc(dayLong(d))}${d === today ? " · Today" : d === tomorrowJo() ? " · Tomorrow" : ""}</h2>
        <button class="btn small dayset-btn" id="ds-edit" title="${changed ? "This day has its own settings" : "Car 1 on the usual hours (Setup)"}">${changed ? `<i class="dot" aria-hidden="true"></i>` : ""}${d === today ? "Today's settings" : "This day's settings"}${changed ? `<span class="sr"> (changed)</span>` : ""}</button>
        <button class="btn small" ${prev ? `data-day="${prev}"` : "disabled"} aria-label="Previous day">‹</button>
        <button class="btn small" ${next ? `data-day="${next}"` : "disabled"} aria-label="Next day">›</button>
      </div>
      ${dayAreas(d).length ? `<p class="muted dayareas">Only takes bookings from: <b>${esc(dayAreas(d).map(areaName).sort().join(", "))}</b></p>` : ""}
      ${warn.length ? `<div class="panel warnbox"><h3>Please check</h3><ul>${warn.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
      ${scheduleHtml(d)}
      <div class="row"><button class="btn" id="d-add">+ Add a booking on this day</button><button class="btn" data-sheet="${d}">Driver sheet for this day</button></div>`;

    wireCommon();
    wireSchedule(d);
    $("d-add").onclick = () => quickAdd({ day: d });
    $("main").querySelector("[data-sheet]").onclick = () => { S.sheetDay = d; S.sheetCar = null; go("sheets"); };
    $("ds-edit").onclick = () => daySettings(d);
    fitGrid();
  }
  // Like Christmas Eve: size the schedule's rows so the whole day fits on screen with no scrolling.
  // A cell holding two families gets two row-units. Below a set height the area line is hidden.
  function fitGrid() {
    const wrap = $("main").querySelector(".grid-wrap"), table = wrap?.querySelector("table");
    if (!table) return;
    const rows = [...table.tBodies[0].rows];
    const units = rows.map((r) => Math.max(1, ...[...r.cells].map((c) => c.querySelectorAll(".fam").length + (c.querySelector(".fam") && c.querySelector(".slotbtn") ? 1 : 0))));
    const total = units.reduce((a, b) => a + b, 0) || 1;
    wrap.style.maxHeight = "none";
    document.body.classList.add("fit-grid");
    const size = (room) => {
      const unit = Math.max(16, Math.floor(room / total));
      table.style.setProperty("--unit", unit + "px");
      table.classList.toggle("tiny", unit < 24);
      rows.forEach((r, i) => (r.style.height = unit * units[i] + "px"));
    };
    size(16 * total);
    const padBottom = parseFloat(getComputedStyle(wrap.parentElement).paddingBottom) || 0;
    size(table.tBodies[0].offsetHeight + innerHeight - wrap.getBoundingClientRect().bottom - padBottom - 2);
    const spill = document.documentElement.scrollHeight - innerHeight;
    if (spill > 0) size(table.tBodies[0].offsetHeight - spill - 2);
    const inner = wrap.scrollHeight - wrap.clientHeight;
    if (inner > 0) size(table.tBodies[0].offsetHeight - inner - 1);
  }
  addEventListener("resize", () => { if (S.tab === "day") fitGrid(); });
  // Put a day back to the usual: running, Car 1 only, the season's hours. Bookings in other cars move
  // to Car 1 if it has room at their time; if one doesn't fit, nothing changes.
  async function resetDay(d) {
    const usual = T.firstCar() ? [T.firstCar().id] : [];
    const keepDayCars = S.dayCars, keepDays = S.days, keepVisits = S.visits, moves = [];
    S.dayCars = S.dayCars.filter((x) => x.day !== d);
    S.days = S.days.filter((x) => x.day !== d);
    for (const v of visitsOn(d).filter((x) => ACTIVE.includes(x.status) && x.visit_time && !usual.includes(x.car_id))) {
      const target = usual.find((c) => !roomFor({ ...v, car_id: c }, d, usual.length >= 2 ? c : 0, hhmm(v.visit_time), v.until_time));
      if (!target) { S.dayCars = keepDayCars; S.days = keepDays; S.visits = keepVisits; return toast(`Can't go back to usual: ${v.name} at ${tclock(v.visit_time)} doesn't fit in ${carName(usual[0])}. Move them first.`); }
      moves.push([v, target]);
      S.visits = S.visits.map((x) => (x.id === v.id ? { ...x, car_id: target } : x));
    }
    S.dayCars = keepDayCars; S.days = keepDays; S.visits = keepVisits;
    if (!confirm(`Put ${dayShort(d)} back to the usual: ${carName(usual[0])} only, on the usual hours, taking every area?${moves.length ? ` ${plural(moves.length, "booking")} will move to ${carName(usual[0])}.` : ""}`)) return;
    const e1 = (await sb.from("dec_day_cars").delete().eq("day", d)).error;
    const e2 = (await sb.from("dec_days").delete().eq("day", d)).error;
    const e3 = dayAreas(d).length ? (await sb.from("dec_day_areas").delete().eq("day", d)).error : null;
    if (e1 || e2 || e3) return toast("Not saved: " + (e1 || e2 || e3).message);
    S.dayAreas = S.dayAreas.filter((x) => x.day !== d);
    S.dayCars = S.dayCars.filter((x) => x.day !== d);
    S.days = S.days.filter((x) => x.day !== d);
    for (const [v, c] of moves) await update(v, { car_id: c }, true);
    toast(`${dayShort(d)} is back to usual`);
    render();
  }
  // Before changing one car on a day that still runs just Car 1, give the day its own row for it.
  async function ownCars(d) {
    if (T.dayChanged(d)) return true;
    const rows = carsOn(d).map((c) => ({ day: d, car_id: c.id, driver: "", phone: "", start_time: null, end_time: null }));
    const { error } = await sb.from("dec_day_cars").insert(rows);
    if (error) { toast("Not saved: " + error.message); return false; }
    S.dayCars = S.dayCars.concat(rows);
    return true;
  }
  async function saveDay(d, patch) {
    const cur = dayRow(d) || { day: d, open: true };
    const row = { ...cur, ...patch };
    const { error } = await sb.from("dec_days").upsert(row);
    if (error) return toast("Not saved: " + error.message);
    S.days = S.days.filter((x) => x.day !== d).concat([row]);
    toast("Saved");
    render();
  }
  // Save one car's settings for one day (driver, phone, hours). Creates the day's row if needed.
  async function saveDayCar(d, id, patch) {
    if (!(await ownCars(d))) return false;
    const cur = S.dayCars.find((x) => x.day === d && x.car_id === id);
    const row = { day: d, car_id: id, driver: "", phone: "", start_time: null, end_time: null, ...(cur || {}), ...patch };
    const { error } = await sb.from("dec_day_cars").upsert(row);
    if (error) { toast("Not saved: " + error.message); return false; }
    S.dayCars = S.dayCars.filter((x) => !(x.day === d && x.car_id === id)).concat([row]);
    toast("Saved");
    render();
    return true;
  }
  // All the settings for one day in a side panel: running or not, and its cars with driver, phone and
  // hours (prefilled with the usual hours from Setup). Nothing is saved until Save, which stores only
  // what differs from the usual day (Car 1 on the usual hours). A car's hours always stretch to cover
  // the bookings it already has.
  function daySettings(d) {
    const s = S.settings, season = { a: hhmm(s.start_time), z: hhmm(s.end_time) };
    const draft = {
      open: dayInfo(d).open,
      cars: carsOn(d).map((c) => ({ id: c.id, name: c.name, driver: c.driver || "", phone: c.phone || "", start: hhmm(c.start_time) || season.a, end: hhmm(c.end_time) || season.z, crew: crewOn(d, c.id) })),
    };
    const oldAreas = dayAreas(d);
    draft.areas = [...oldAreas];
    const changedNow = T.dayChanged(d) || !!dayRow(d) || oldAreas.length > 0;
    const areaList = S.areas.filter((a) => a.active || oldAreas.includes(a.id));
    const carHtml = () => draft.cars.map((c, i) => `<div class="carcard">
        <div class="carcard-top"><b>${esc(c.name)}</b>${draft.cars.length > 1 ? `<button class="btn small danger" data-rm="${i}">Remove</button>` : ""}</div>
        <div class="g2">
          <label class="f"><span>Starts</span><input type="time" data-i="${i}" data-k="start" value="${c.start}"></label>
          <label class="f"><span>Ends</span><input type="time" data-i="${i}" data-k="end" value="${c.end}"></label>
        </div>
        <div class="crewbox" data-crew-i="${i}"><h4>Crew</h4>
          ${crewForm(c.crew, c, !!S.crew)}
          ${S.crew && crewNear(d, c.id) ? `<button type="button" class="btn small" data-crew-copy="${i}">Copy the crew from ${esc(dayShort(crewNear(d, c.id).day))}</button>` : ""}</div></div>`).join("");
    overlay("drawer", `${esc(dayLong(d))}`, `
      <label class="row"><input type="checkbox" id="x-open" ${draft.open ? "checked" : ""}> Running this day</label>
      <div class="sec"><h3>Cars</h3>
        <p class="muted" style="margin:0;font-size:13.5px">The hours start as the usual ones from Setup (${esc(shortClock(season.a))} to ${esc(shortClock(season.z))}). Change them here for ${esc(dayShort(d))} only. If a car already has a booking outside its hours, they stretch to cover it. Any car goes to any area: each extra car adds places at every time on the website.</p>
        <div class="carcards" id="x-cars">${carHtml()}</div>
        <div><button class="btn" id="x-add">+ Add a car</button></div>
      </div>
      <div class="sec"><h3>Areas</h3>
        <div class="seg" id="x-amode"><button type="button" data-am="all" aria-pressed="${!oldAreas.length}">All areas</button><button type="button" data-am="some" aria-pressed="${oldAreas.length > 0}">Only some areas</button></div>
        <div id="x-areas" ${oldAreas.length ? "" : "hidden"}>
          <p class="muted" style="margin:0 0 8px;font-size:13.5px">Families from other areas can't pick ${esc(dayShort(d))} on the website. Bookings already made stay as they are.</p>
          <div class="areapick">${areaList.map((a) => `<label><input type="checkbox" data-area="${a.id}" ${oldAreas.includes(a.id) ? "checked" : ""}> ${esc(a.name_en)}</label>`).join("")}</div>
        </div>
      </div>`,
      `<button class="btn primary" id="x-save">Save</button>${changedNow ? `<button class="btn" id="x-reset">Back to usual</button>` : ""}<button class="btn" id="x-cancel">Cancel</button>`,
      (close) => {
        $("x-cancel").onclick = close;
        if ($("x-reset")) $("x-reset").onclick = () => { close(); resetDay(d); };
        wireSeg("x-amode", "am", (m) => { $("x-areas").hidden = m !== "some"; });
        const sync = () => {
          draft.open = $("x-open").checked;
          draft.areas = segValue("x-amode", "am") === "some" ? [...$("x-areas").querySelectorAll("[data-area]:checked")].map((el) => Number(el.dataset.area)) : [];
          $("x-cars").querySelectorAll("[data-i]").forEach((el) => { draft.cars[Number(el.dataset.i)][el.dataset.k] = el.value.trim(); });
          $("x-cars").querySelectorAll("[data-crew-i]").forEach((el) => { const r = readCrew(el), c = draft.cars[Number(el.dataset.crewI)]; Object.assign(c, { driver: r.driver, phone: r.phone }); if (S.crew) c.crew = r.crew; });
        };
        const wire = () => {
          $("x-cars").querySelectorAll("[data-rm]").forEach((el) => (el.onclick = () => { sync(); draft.cars.splice(Number(el.dataset.rm), 1); $("x-cars").innerHTML = carHtml(); wire(); }));
          $("x-cars").querySelectorAll("[data-crew-copy]").forEach((el) => (el.onclick = () => {
            const i = Number(el.dataset.crewCopy), from = crewNear(d, draft.cars[i].id);
            fillCrew(el.closest("[data-crew-i]"), from); toast(`Copied from ${dayShort(from.day)}. Press Save to keep it.`);
          }));
        };
        wire();
        $("x-add").onclick = async () => {
          sync();
          const ids = draft.cars.map((c) => c.id);
          let next = [...S.cars].sort((a, b) => a.sort - b.sort || a.id - b.id).find((c) => !ids.includes(c.id));
          if (!next) {
            const n = Math.max(0, ...S.cars.map((c) => c.sort)) + 1;
            const { data, error } = await sb.from("dec_cars").insert({ name: `Car ${S.cars.length + 1}`, sort: n }).select().single();
            if (error) return toast("Not added: " + error.message);
            S.cars.push(data); next = data;
          }
          draft.cars.push({ id: next.id, name: next.name, driver: "", phone: "", start: season.a, end: season.z, crew: crewOn(d, next.id) });
          draft.cars.sort((a, b) => carById(a.id).sort - carById(b.id).sort || a.id - b.id);
          $("x-cars").innerHTML = carHtml(); wire();
        };
        $("x-save").onclick = async () => {
          sync();
          if (segValue("x-amode", "am") === "some" && !draft.areas.length) return toast("Tick at least one area, or choose All areas.");
          const areasSame = draft.areas.length === oldAreas.length && draft.areas.every((id) => oldAreas.includes(id));
          for (const c of draft.cars) {
            if (!c.start || !c.end) return toast(`Fill in both hours for ${c.name}.`);
            if (tmin(c.end) <= tmin(c.start)) return toast(`${c.name} must finish after it starts.`);
          }
          // Store only what differs from the usual (empty hours = the usual ones).
          const own = (t, u) => (hhmm(t) === u ? null : hhmm(t));
          const carRows = draft.cars.map((c) => ({ day: d, car_id: c.id, driver: c.driver, phone: c.phone, start_time: own(c.start, season.a), end_time: own(c.end, season.z) }));
          const first = T.firstCar();
          const plain = (rows) => rows.length === 1 && first && rows[0].car_id === first.id && rows.every((r) => !r.driver && !r.phone && !r.start_time && !r.end_time);
          const dayNew = { day: d, open: draft.open };
          // Try it out: bookings in a car taken off move to a car with room at their time
          // (if one doesn't fit, nothing is saved), then each car's hours stretch to cover its bookings.
          const keep = { days: S.days, dayCars: S.dayCars, visits: S.visits }, moves = [], stretched = [];
          S.days = S.days.filter((x) => x.day !== d).concat(draft.open ? [] : [dayNew]);
          S.dayCars = S.dayCars.filter((x) => x.day !== d).concat(carRows);
          const ids = carRows.map((r) => r.car_id);
          const live = () => visitsOn(d).filter((x) => ACTIVE.includes(x.status) && x.visit_time);
          for (const v of live().filter((x) => !ids.includes(x.car_id))) {
            const target = ids.find((c) => !roomFor({ ...v, car_id: c }, d, ids.length >= 2 ? c : 0, hhmm(v.visit_time), v.until_time));
            if (!target) { Object.assign(S, keep); return toast(`Not saved: ${v.name} at ${tclock(v.visit_time)} doesn't fit in the cars left. Move them first.`); }
            moves.push([v, target]);
            S.visits = S.visits.map((x) => (x.id === v.id ? { ...x, car_id: target } : x));
          }
          const step = s.slot_minutes;
          for (const r of carRows) {
            const mine = live().filter((v) => ids.length < 2 || v.car_id === r.car_id);
            if (!mine.length) continue;
            const a = Math.min(...mine.map((v) => tmin(v.visit_time))), z = Math.max(...mine.map((v) => (v.until_time ? tmin(v.until_time) : tmin(v.visit_time) + step)));
            const ra = tmin(r.start_time || season.a), rz = tmin(r.end_time || season.z);
            if (a < ra) r.start_time = own(fromMin(a), season.a);
            if (z > rz) r.end_time = own(fromMin(z), season.z);
            if (a < ra || z > rz) stretched.push(`${carName(r.car_id)} now ${shortClock(r.start_time || season.a)} to ${shortClock(r.end_time || season.z)}`);
          }
          Object.assign(S, keep);
          const carsUsual = plain(carRows);
          const crewChanged = S.crew ? draft.cars.filter((c) => JSON.stringify(crewClean(c.crew)) !== JSON.stringify(crewClean(crewOn(d, c.id)))) : [];
          if (draft.open && carsUsual && !changedNow && !draft.areas.length && !crewChanged.length) { close(); return toast("Nothing changed: it's still a usual day."); }
          const away = draft.areas.length && !areasSame ? visitsOn(d).filter((v) => ["new", "confirmed"].includes(v.status) && v.area_id && !draft.areas.includes(v.area_id)) : [];
          if (away.length && !confirm(`${away.length === 1 ? `${away[0].name} (${areaName(away[0].area_id)}) is from an area` : `${away.length} bookings on ${dayShort(d)} are from areas (${away.map((v) => areaName(v.area_id)).filter((x, i, l) => l.indexOf(x) === i).join(", ")})`} this day won't take. ${away.length === 1 ? "It stays" : "They stay"} booked; only new website bookings are limited. Save?`)) return;
          if (!draft.open && visitsOn(d).some((v) => ["new", "confirmed"].includes(v.status)) && dayInfo(d).open
            && !confirm(`${dayLong(d)} has bookings. Set it to not running anyway? They stay as they are; only new bookings stop.`)) return;
          const e1 = draft.open ? (await sb.from("dec_days").delete().eq("day", d)).error : (await sb.from("dec_days").upsert(dayNew)).error;
          if (e1) return toast("Not saved: " + e1.message);
          const e2 = (await sb.from("dec_day_cars").delete().eq("day", d)).error;
          if (e2) return toast("Not saved: " + e2.message);
          if (!carsUsual) { const { error } = await sb.from("dec_day_cars").insert(carRows); if (error) return toast("Not saved: " + error.message); }
          if (!areasSame) {
            const e3 = (await sb.from("dec_day_areas").delete().eq("day", d)).error;
            if (e3) return toast("Not saved: " + e3.message);
            const areaRows = draft.areas.map((id) => ({ day: d, area_id: id }));
            if (areaRows.length) { const { error } = await sb.from("dec_day_areas").insert(areaRows); if (error) return toast("Not saved: " + error.message); }
            S.dayAreas = S.dayAreas.filter((x) => x.day !== d).concat(areaRows);
          }
          // Each car's crew for this day (the printed package): saved when it changed; emptied = removed.
          for (const c of crewChanged) {
            const row = { day: d, car_id: c.id, ...crewClean(c.crew) };
            const { error } = crewFilled(row) ? await sb.from("dec_car_crew").upsert(row) : await sb.from("dec_car_crew").delete().eq("day", d).eq("car_id", c.id);
            if (error) return toast("Not saved: " + error.message);
            S.crew = S.crew.filter((x) => !(x.day === d && x.car_id === c.id)).concat(crewFilled(row) ? [row] : []);
          }
          S.days = S.days.filter((x) => x.day !== d).concat(draft.open ? [] : [dayNew]);
          S.dayCars = S.dayCars.filter((x) => x.day !== d).concat(carsUsual ? [] : carRows);
          for (const [v, c] of moves) await update(v, { car_id: c }, true);
          close();
          const said = [moves.length ? `${plural(moves.length, "booking")} moved` : "", stretched.length ? `hours stretched to cover bookings: ${stretched.join(", ")}` : ""].filter(Boolean).join("; ");
          toast(draft.open && carsUsual && !draft.areas.length && !crewChanged.length && changedNow ? `${dayShort(d)} is back to usual` : `Saved for ${dayShort(d)}${said ? `. ${said[0].toUpperCase()}${said.slice(1)}.` : ""}`);
          render();
        };
      });
  }

  // ===== Bookings: the same list as Christmas Eve, for all of December =====
  function viewBookings() {
    const today = todayJo(), sv = seasonVisits();
    const active = sv.filter((v) => ACTIVE.includes(v.status));
    const count = (st) => sv.filter((v) => v.status === st).length;
    const flags = (S.flags = flagMap());
    const FILTERS = [["all", "All"], ["new", "To call"], ["confirmed", "Confirmed"], ["check", "Needs a check"], ["done", "Visited"], ["cancelled", "Cancelled"]];
    const inFilter = (v) => (S.filter === "all" ? v.status !== "cancelled" : S.filter === "check" ? flags.has(v.id) : v.status === S.filter);
    const q = S.search.trim().toLowerCase();
    const list = sv
      .filter(inFilter)
      .filter((v) => !q || [v.ref, v.name, v.phone, areaName(v.area_id), carName(v.car_id), dayShort(v.day)].join(" ").toLowerCase().includes(q))
      .sort((a, b) => a.day.localeCompare(b.day) || byTime(a, b));
    $("main").innerHTML = `
      <div class="tiles">
        <button class="tile" data-go="calendar"><b>${active.filter((v) => v.day >= today).length}</b><span>Visits booked from today</span></button>
        <button class="tile call" data-filter="new"><b>${count("new")}</b><span>Families to call and confirm</span></button>
        <button class="tile wait"><b>${active.filter((v) => v.kind === "event").length}</b><span>Events (companies, schools, parties)</span></button>
        <button class="tile" data-filter="done"><b>${count("done")}</b><span>Visited so far</span></button>
        <button class="tile money" data-go="donations"><b>${jd(sv.reduce((t, v) => t + (Number(v.amount) || 0), 0))}</b><span>Donations recorded</span></button>
      </div>
      <input class="search" id="keep-search" type="search" placeholder="Find a family: name, phone, booking number, area or day" value="${esc(S.search)}" autocomplete="off">
      <div class="chips">${FILTERS.map(([k, t]) => `<button class="chip" data-filter="${k}" aria-pressed="${S.filter === k}">${t}<span class="n">${sv.filter((v) => (k === "all" ? v.status !== "cancelled" : k === "check" ? flags.has(v.id) : v.status === k)).length}</span></button>`).join("")}</div>
      <div class="list">${list.map(itemHtml).join("") || `<div class="empty">${q ? "No family matches your search." : "Nothing here yet."}</div>`}</div>`;
    $("keep-search").oninput = (e) => { S.search = e.target.value; render(); $("keep-search").focus(); $("keep-search").setSelectionRange(S.search.length, S.search.length); };
    wireCommon();
  }
  function itemHtml(v) {
    const when = `<b>${esc(dayShort(v.day))}</b><span>${v.visit_time ? esc(tclock(v.visit_time)) : "No time"}${isMulti(v.day) ? " · " + esc(carName(v.car_id)) : ""}</span>`;
    const act = v.status === "new" ? `<button class="btn small do-confirm" data-confirm="${v.id}" title="Press after you've called them and they've confirmed">Mark confirmed</button>` : "";
    return `<div class="item" data-open="${v.id}" role="button" tabindex="0">
      <div class="when">${when}</div>
      <div class="who"><b>${esc(v.name)}</b> ${kindTag(v)}${flagTags(S.flags?.get(v.id))}<div>${esc(areaName(v.area_id))} · <span class="num">${esc(v.phone)}</span> · ${esc(v.ref)}</div></div>
      <div class="act"><span class="pill ${v.status}">${STATUS[v.status]}</span>${v.pay_method && v.status !== "cancelled" ? `<span class="pill${v.pay_method === "none" ? "" : " money"}">${esc(v.pay_method === "none" ? "Didn't pay" : jd(v.amount))}</span>` : ""}${act}</div>
    </div>`;
  }

  // ===== Donations: like Christmas Eve's, day by day =====
  // Pick a day, then a car. Recording what a family gave (or Didn't pay) is the only way a booking
  // becomes Visited; clearing it puts the booking back to Confirmed. Paid before the visit's day = Prepaid:
  // the booking stays as it is, and from its day a "Mark visited" button closes it. Each car also has one expenses
  // total for the day, which gives the net income. A dot marks a day that has passed with payments missing.
  const payFor = (v) => {
    S.payDay = v.day; S.payCar = isMulti(v.day) ? (v.car_id ? String(v.car_id) : "none") : null; go("donations");
    const r = $("main").querySelector(`[data-pay="${v.id}"]`);
    if (r) { r.scrollIntoView({ block: "center" }); r.querySelector("input")?.focus(); }
  };
  function viewDonations() {
    const today = todayJo(), sv = seasonVisits().filter((v) => v.status !== "cancelled");
    const onDay = (d) => sv.filter((v) => v.day === d && v.visit_time).sort(byTime);
    const missing = (d) => d <= today && onDay(d).some((v) => v.status !== "done");
    if (!S.payDay || !inSeason(S.payDay)) S.payDay = inSeason(today) && onDay(today).length ? today
      : [...visitDays()].reverse().find((d) => d <= today && missing(d)) || visitDays().find((d) => d >= today && onDay(d).length) || visitDays()[0];
    const d = S.payDay, list = onDay(d), cars = carsOn(d), multi = cars.length >= 2;
    // One car at a time, the same as Christmas Eve: a family with no car yet shows under "No car".
    const groups = multi ? cars.map((c) => [c, list.filter((v) => v.car_id === c.id)]).concat([[null, list.filter((v) => !cars.some((c) => c.id === v.car_id))]]).filter(([c, l]) => c || l.length) : [[cars[0], list]];
    const gKey = (c) => (c ? String(c.id) : "none");
    if (!groups.some(([c]) => gKey(c) === S.payCar)) S.payCar = gKey((groups.find(([, l]) => l.length) || groups[0])[0]);
    const [car, carList] = groups.find(([c]) => gKey(c) === S.payCar);
    const exp = (id) => Number((S.expenses || []).find((x) => x.day === d && x.car_id === id)?.amount || 0);
    const gave = (l) => l.filter((v) => v.pay_method).reduce((n, v) => n + Number(v.amount || 0), 0);
    // Prepaid: paid, not visited yet. From the visit's day it gets a "Mark visited" button.
    const preTag = (v) => (v.pay_method && v.status !== "done" ? ` <span class="pill prepaid">Prepaid</span>${v.day <= today ? ` <button type="button" class="btn small good" data-visited>Mark visited</button>` : ""}` : "");
    const howOpts = (v) => `<option value="">Not recorded</option>` + Object.entries(PAY).map(([k, t]) => `<option value="${k}" ${v.pay_method === k ? "selected" : ""}>${t}</option>`).join("");
    const row = (v) => `<div class="prow" data-pay="${v.id}">
        <span class="ptime num">${esc(tclock(v.visit_time))}</span>
        <span class="pwho"><span class="pname"><b>${esc(v.name)}</b> ${kindTag(v)}</span><span class="muted">${esc(areaName(v.area_id))}${v.pay_plan ? ` · said ${esc(PAY[v.pay_plan])}` : ""} · <span class="pill ${v.status}" data-pill>${STATUS[v.status]}</span><span data-pre>${preTag(v)}</span></span></span>
        <input type="number" min="0" step="0.5" inputmode="decimal" data-k="amount" value="${v.amount ?? ""}" placeholder="JD" aria-label="Amount (JD) for ${esc(v.name)}">
        <select data-k="pay_method" aria-label="How ${esc(v.name)} paid">${howOpts(v)}</select>
        <span class="saved" data-saved></span></div>`;
    const expBox = !car ? "" : S.expenses ? `<div class="pexp">
        <label class="f"><span>${esc(car.name)}'s expenses on ${esc(dayShort(d))} (JD)</span><input id="exp-amt" type="number" min="0" step="0.5" inputmode="decimal" value="${exp(car.id) || ""}" placeholder="0"></label>
        <span class="saved" id="exp-saved"></span>
        <p class="pnet" id="pnet"></p></div>`
      : `<p class="muted" style="margin:0">Expenses need a database update: run supabase/santa-expenses.sql in Supabase › SQL Editor.</p>`;
    $("main").innerHTML = intro("Donations", "Pick a day and a car. Recording what a family gave marks the visit as Visited (before the visit's day, it's saved as Prepaid). Everything saves as you type.") + `
      <div class="tiles" id="pay-tiles"></div>
      <p class="muted paysplit" id="pay-split"></p>
      <div class="paydays">${seasonDays().map((x) => isEve(x)
        ? `<button class="eve" disabled title="Christmas Eve has its own donations page">24<small>Eve</small></button>`
        : `<button data-payday="${x}" aria-pressed="${x === d}" class="${onDay(x).length ? "has" : ""}${x < today ? " past" : ""}">${Number(x.slice(8))}<small>${onDay(x).length ? plural(onDay(x).length, "visit") : fmt(x, { weekday: "short" })}</small>${missing(x) ? `<i class="pdot" title="Payments not recorded yet"></i>` : ""}</button>`).join("")}</div>
      ${multi ? `<div class="chips">${groups.map(([c, l]) => `<button class="chip" data-paycar="${gKey(c)}" aria-pressed="${gKey(c) === S.payCar}">${esc(c ? c.name : "No car")}<span class="n">${l.length}</span></button>`).join("")}</div>` : ""}
      <div class="panel"><h3>${esc(dayLong(d))}${multi ? ` · ${esc(car ? car.name : "No car")}` : ""}${car?.driver ? ` · ${esc(car.driver)}` : ""}</h3>
        ${carList.length ? `<div class="plist">${carList.map(row).join("")}</div>` : `<div class="empty">${list.length ? "No visits for this car." : "No bookings on this day."}</div>`}
        ${expBox}
      </div>
      <div class="panel"><div class="row"><h3 style="flex:1">${esc(dayShort(d))} by car</h3><button class="btn small" id="don-xls">Export to Excel</button></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Car</th><th>Paid</th><th>Donations</th><th>Expenses</th><th>Net</th></tr></thead><tbody id="by-car"></tbody></table></div></div>`;
    const tiles = () => {
      const got = sv.filter((v) => v.pay_method), sum = (k) => got.filter((v) => !k || v.pay_method === k).reduce((n, v) => n + Number(v.amount || 0), 0);
      const due = sv.filter((v) => v.day <= today), spent = seasonExpenses();
      $("pay-tiles").innerHTML = `<div class="tile money"><b>${jd(sum())}</b><span>Donations so far</span></div>
        <div class="tile"><b>${jd(spent)}</b><span>Expenses so far</span></div>
        <div class="tile ${sum() - spent < 0 ? "call" : "money"}"><b>${jd(sum() - spent)}</b><span>Net income so far</span></div>
        <div class="tile"><b>${due.filter((v) => v.pay_method).length} <span class="muted" style="font-size:16px">of ${due.length}</span></b><span>Visits so far with a payment recorded</span></div>`;
      $("pay-split").textContent = ["cash", "cliq", "transfer"].map((k) => `${PAY[k]} ${jd(sum(k))}`).join(" · ");
      const line = (name, l, e) => `<td class="num">${l.filter((v) => v.pay_method).length} of ${l.length}</td><td class="num">${jd(gave(l))}</td><td class="num">${jd(e)}</td><td class="num"><b>${jd(gave(l) - e)}</b></td>`;
      $("by-car").innerHTML = groups.map(([c, l]) => `<tr><td>${esc(c ? c.name : "No car")}</td>${line(c, l, c ? exp(c.id) : 0)}</tr>`).join("")
        + (multi ? `<tr class="total"><td><b>Day total</b></td>${line(null, list, cars.reduce((n, c) => n + exp(c.id), 0))}</tr>` : "");
      if ($("pnet")) $("pnet").innerHTML = `Donations ${jd(gave(carList))} · Expenses ${jd(exp(car.id))} · <b>Net ${jd(gave(carList) - exp(car.id))}</b>`;
    };
    tiles();
    $("main").querySelectorAll("[data-payday]").forEach((el) => (el.onclick = () => { S.payDay = el.dataset.payday; S.payCar = null; render(); }));
    $("main").querySelectorAll("[data-paycar]").forEach((el) => (el.onclick = () => { S.payCar = el.dataset.paycar; render(); }));
    $("don-xls").onclick = exportXls;
    $("main").querySelectorAll("[data-pay]").forEach((r) => {
      const v = visitById(r.dataset.pay), amt = r.querySelector("[data-k=amount]"), how = r.querySelector("[data-k=pay_method]"), saved = r.querySelector("[data-saved]");
      let timer;
      const save = async (typing) => {
        // An amount with no method takes what they said they'd pay with (else cash); Didn't pay means 0.
        if (amt.value !== "" && Number(amt.value) > 0 && !how.value) how.value = v.pay_plan || "cash";
        if (how.value === "none" && v.day > today && v.status !== "done") { how.value = v.pay_method || ""; saved.textContent = ""; return toast("Didn't pay can only be chosen once the visit's day has come."); }
        if (how.value === "none") amt.value = "";
        const full = how.value === "none" || (how.value && Number(amt.value) > 0), empty = !how.value && amt.value === "";
        if (!full && !empty) { if (!typing) saved.textContent = "Add the amount"; return; }
        // Recorded = Visited (Prepaid, status unchanged, before the visit's day). Cleared = back to Confirmed.
        const patch = full ? { pay_method: how.value, amount: how.value === "none" ? null : Number(amt.value), status: v.day > today && v.status !== "done" ? v.status : "done" }
          : { pay_method: null, amount: null, status: v.status === "done" ? "confirmed" : v.status };
        if (patch.amount === v.amount && patch.pay_method === v.pay_method && patch.status === v.status) { saved.textContent = ""; return; }
        const before = { status: v.status, pay_method: v.pay_method, amount: v.amount };
        saved.textContent = "Saving…";
        const { error } = await sb.from("dec_visits").update(patch).eq("id", v.id);
        if (error) { saved.textContent = ""; return toast("Not saved: " + error.message); }
        Object.assign(v, patch);
        saved.textContent = "Saved";
        const pill = r.querySelector("[data-pill]");
        pill.className = `pill ${v.status}`; pill.textContent = STATUS[v.status];
        r.querySelector("[data-pre]").innerHTML = preTag(v); wireVisited(r, v);
        if (before.status !== v.status) toast(`${v.name}: ${STATUS[v.status]}`, () => update(v, before, true));
        else if (full && !before.pay_method) toast(`${v.name}: Prepaid. Mark them visited here on ${dayShort(v.day)}.`);
        tiles();
        const btn = $("main").querySelector(`[data-payday="${d}"] .pdot`);
        if (btn && !missing(d)) btn.remove();
      };
      amt.oninput = () => { clearTimeout(timer); timer = setTimeout(() => save(true), 700); };
      amt.onchange = () => { clearTimeout(timer); save(); };
      how.onchange = () => { if (!how.value) amt.value = ""; save(); };
      wireVisited(r, v);
    });
    function wireVisited(r, v) {
      const btn = r.querySelector("[data-visited]");
      if (btn) btn.onclick = async () => {
        const before = { status: v.status };
        if (await update(v, { status: "done" }, true)) toast(`${v.name}: Visited`, () => update(v, before, true));
      };
    }
    const ea = $("exp-amt");
    if (ea) {
      let timer;
      const saveExp = async () => {
        const val = ea.value === "" ? 0 : Number(ea.value);
        if (!(val >= 0)) return ($("exp-saved").textContent = "Check the amount");
        if (val === exp(car.id)) return;
        $("exp-saved").textContent = "Saving…";
        const { error } = val ? await sb.from("dec_expenses").upsert({ day: d, car_id: car.id, amount: val })
          : await sb.from("dec_expenses").delete().eq("day", d).eq("car_id", car.id);
        if (error) { $("exp-saved").textContent = ""; return toast("Not saved: " + error.message); }
        S.expenses = S.expenses.filter((x) => !(x.day === d && x.car_id === car.id)).concat(val ? [{ day: d, car_id: car.id, amount: val }] : []);
        $("exp-saved").textContent = "Saved";
        tiles();
      };
      ea.oninput = () => { clearTimeout(timer); timer = setTimeout(saveExp, 700); };
      ea.onchange = () => { clearTimeout(timer); saveExp(); };
    }
  }
  const seasonExpenses = () => (S.expenses || []).filter((x) => inSeason(x.day)).reduce((n, x) => n + Number(x.amount || 0), 0);

  // ===== Driver sheets =====
  function sheetStops(d, carId) {
    return visitsOn(d).filter((v) => ["confirmed", "done"].includes(v.status) && v.visit_time
      && (!isMulti(d) || (carId === "none" ? !carsOn(d).some((c) => c.id === v.car_id) : v.car_id === carId))).sort(byTime);
  }
  // Driver sheets (the same as Christmas Eve's): time, name, phone, area and directions only.
  const sheetCar = (d, car) => (car === "none" ? null : car || carsOn(d)[0] || null);
  const sheetTitle = (d, car) => (car === "none" ? "No car yet" : sheetCar(d, car)?.name || "Santa visits");
  const stopsFor = (d, car) => sheetStops(d, car === "none" ? "none" : car?.id).map((v) => ({ time: whenText(v), name: v.name + (v.kind === "event" ? " (event)" : ""),
    phone: v.phone, area: areaName(v.area_id), details: v.address_details, url: mapsLink(v), paid: !paidText(v) ? "" : v.pay_method === "none" ? "Didn't pay" : `Paid ${paidText(v)}` }));
  const crewClean = (c) => ({ vehicle: c?.vehicle || "", driver_role: c?.driver_role || "", people: (c?.people || []).filter((x) => x.name) });
  const crewFilled = (c) => !!(c && (c.vehicle || c.driver_role || (c.people || []).some((x) => x.name)));
  const crewOn = (d, carId) => (S.crew || []).find((x) => x.day === d && x.car_id === carId) || null;
  // The same car's crew on its nearest other day (earlier first), to copy.
  const crewNear = (d, carId) => (S.crew || []).filter((x) => x.car_id === carId && x.day !== d && ((x.people || []).length || x.vehicle || x.driver_role))
    .sort((a, b) => (a.day > d) - (b.day > d) || Math.abs(dayNum(a.day) - dayNum(d)) - Math.abs(dayNum(b.day) - dayNum(d)))[0] || null;
  function sheetText(d, car) {
    const stops = stopsFor(d, car), c = sheetCar(d, car);
    return driverText({ title: `${sheetTitle(d, car)} · ${dayLong(d)}`, sub: [c?.driver ? `Driver: ${c.driver}` : "", `${stops.length} ${stops.length === 1 ? "stop" : "stops"}`].filter(Boolean).join(" · "), stops });
  }
  // Reports: the financial PDFs (reports.js, the same in both admins).
  const viewReports = () => SantaReports.view($("main"), { sb, overlay, toast });
  function viewSheets() {
    const today = todayJo();
    if (!S.sheetDay || !inSeason(S.sheetDay)) S.sheetDay = inSeason(today) ? today : visitDays().find((d) => d >= today) || visitDays()[0];
    const d = S.sheetDay, cars = carsOn(d), multi = cars.length >= 2;
    const hasNone = multi && sheetStops(d, "none").length;
    if (multi && !(S.sheetCar === "none" && hasNone) && !cars.some((c) => c.id === S.sheetCar)) S.sheetCar = cars[0].id;
    const car = multi ? (S.sheetCar === "none" ? "none" : cars.find((c) => c.id === S.sheetCar)) : null;
    const text = sheetText(d, car);
    const phone = multi ? (car !== "none" ? car.phone : "") : cars[0]?.phone;
    const driver = multi ? (car !== "none" ? car.driver : "") : cars[0]?.driver;
    const carLabel = multi ? (car === "none" ? "No car yet" : car.name) : cars[0]?.name || "";
    $("main").innerHTML = intro("Driver packages", "Each car's printed package for a day (front sheet and stops), or its stops sent to the driver on WhatsApp.") + `
      <div class="row"><label class="f" style="min-width:260px"><span>Day</span><select id="sh-day">${dayOptions(d)}</select></label></div>
      ${multi ? `<div class="chips">${cars.map((c) => `<button class="chip" data-shcar="${c.id}" aria-pressed="${c.id === S.sheetCar}">${esc(c.name)}<span class="n">${sheetStops(d, c.id).length}</span></button>`).join("")}
        ${hasNone ? `<button class="chip" data-shcar="none" aria-pressed="${S.sheetCar === "none"}">No car yet<span class="n">${sheetStops(d, "none").length}</span></button>` : ""}</div>` : ""}
      ${sheetPanel({ title: carLabel || "Santa visits", driver, phone, stops: stopsFor(d, car), printId: "sh-pdf", printSub: "Front sheet and stops",
        copyId: "sh-copy", waHref: waNumber(phone) ? waLink(phone, text) : "", noPhone: car === "none" ? "" : "add it in this day's settings" })}
      ${multi ? allCarsPanel({ cars: cars.length, stops: cars.reduce((n, c) => n + sheetStops(d, c.id).length, 0) + (hasNone ? sheetStops(d, "none").length : 0), pdfId: "sh-pdf-all" }) : ""}`;
    $("sh-day").onchange = (e) => { S.sheetDay = e.target.value; S.sheetCar = null; render(); };
    $("main").querySelectorAll("[data-shcar]").forEach((el) => (el.onclick = () => { S.sheetCar = el.dataset.shcar === "none" ? "none" : Number(el.dataset.shcar); render(); }));
    if ($("sc-nophone")) $("sc-nophone").onclick = () => daySettings(d);
    $("sh-pdf").onclick = (e) => downloadDay(d, multi ? [car] : [null], e.currentTarget);
    if ($("sh-pdf-all")) $("sh-pdf-all").onclick = (e) => downloadDay(d, hasNone ? [...cars, "none"] : cars, e.currentTarget);
    const pvCar = multi ? car : null, pvName = carLabel || "Santa visits";
    $("pv-print").onclick = () => overlay("modal pv", `${esc(pvName)} PDF`, `<div class="pv-wrap" id="pv-wrap"></div>`,
      `<button class="btn primary" id="pv-go">Download ${esc(pvName)} (PDF)</button><button class="btn" id="pv-close">Close</button>`, (close) => {
        $("pv-close").onclick = close; $("pv-go").onclick = (e) => downloadDay(d, [pvCar], e.currentTarget);
        showPages($("pv-wrap"), decPackage(d, pvCar));
      });
    $("pv-msg").onclick = () => overlay("modal pv-msg", `Message for ${esc(driver || pvName)}`, `<pre class="wa">${waPreview(text)}</pre>`,
      `<button class="btn primary" id="pv-copy">Copy message</button><button class="btn" id="pv-close">Close</button>`, (close) => {
        $("pv-close").onclick = close; $("pv-copy").onclick = async () => { if (await copyText(text)) { toast("Copied. Paste it in WhatsApp."); close(); } else toast("Couldn't copy here."); };
      });
    $("sh-copy").onclick = async () => {
      if (await copyText(text)) { toast("Copied. Paste it in WhatsApp."); logEvent("copied", `Copied the December sheet for ${dayShort(d)}`); }
      else toast("Couldn't copy here. Use Send on WhatsApp instead.");
    };
  }
  // One car's package for a day: the front sheet (areas, crew, expenses), then its stops.
  function decPackage(d, car) {
    const c = sheetCar(d, car), date = `${dayLong(d)} ${d.slice(0, 4)}`, stops = stopsFor(d, car);
    return carFront({ title: sheetTitle(d, car), date, crew: c ? crewOn(d, c.id) : null, driver: c?.driver, phone: c?.phone, stops })
      + driverSheet({ title: sheetTitle(d, car), date, driver: c?.driver, phone: c?.phone, stops });
  }
  // Download one car's package for the day as its PDF, or every car's as one zip with a PDF for each.
  async function downloadDay(d, list, btn) {
    const b = btn?.querySelector("b") || btn, label = b?.textContent;
    if (btn) { btn.disabled = true; b.textContent = "Preparing…"; }
    toast(list.length > 1 ? `Making ${list.length} PDFs, one per car. This takes a moment.` : "Making the PDF…");
    try {
      await downloadPdfs(list.map((car) => ({ name: `${sheetTitle(d, car)} ${dayShort(d)}`, html: decPackage(d, car) })), `December ${dayShort(d)} car packages`);
      toast(list.length > 1 ? "Downloaded: one zip with a PDF for each car." : "Downloaded.");
    } catch (err) { console.error(err); toast("Couldn't make the PDF: " + err.message); }
    if (btn) { btn.disabled = false; b.textContent = label; }
  }

  // ===== Excel =====
  // Asks first, then downloads.
  function exportXls() {
    if (!window.XLSX) return toast("The Excel tool didn't load. Check your connection and refresh.");
    const n = seasonVisits().length;
    modal("Export to Excel", `<p style="margin:0">Download all ${n} December ${n === 1 ? "booking" : "bookings"} as an Excel file?</p>
      <p class="muted" style="margin:0">It has every booking, the families to call, and the payments. Keep it private: it has names and phone numbers.</p>`,
      `<button class="btn primary" id="x-go">Download</button><button class="btn" id="x-no">Cancel</button>`, (close) => {
        $("x-no").onclick = close;
        $("x-go").onclick = () => { close(); writeXls(); };
      });
  }
  function writeXls() {
    const row = (v) => ({
      Ref: v.ref, Day: dayShort(v.day), Date: v.day, Time: v.visit_time ? tclock(v.visit_time) : "", Until: v.until_time ? tclock(v.until_time) : "",
      Car: isMulti(v.day) ? (carById(v.car_id)?.name || "") : (carsOn(v.day)[0]?.name || ""), Status: STATUS[v.status], Type: KIND[v.kind] || v.kind,
      Name: v.name, Phone: v.phone, Area: areaName(v.area_id), Address: v.address_details, "Google Maps link": v.maps_link, Notes: v.notes, "Team notes": v.team_notes,
      "Said they'd pay by": v.pay_plan ? PAY[v.pay_plan] : "", "How they paid": v.pay_method && v.status !== "cancelled" ? PAY[v.pay_method] : "", "Amount (JD)": v.status !== "cancelled" ? v.amount ?? "" : "", "Time they asked for": v.preferred_time ? tclock(v.preferred_time) : "", Booked: dateTime(v.created_at),
    });
    const sv = seasonVisits().sort((a, b) => a.day.localeCompare(b.day) || byTime(a, b));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sv.map(row)), "All bookings");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sv.filter((v) => v.status === "new").map(row)), "To call");
    const got = sv.filter((v) => v.status === "done");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
      ...Object.entries(PAY).filter(([k]) => k !== "none").map(([k, t]) => ({ What: t, Visits: got.filter((v) => v.pay_method === k).length, "Amount (JD)": got.filter((v) => v.pay_method === k).reduce((n, v) => n + Number(v.amount || 0), 0) })),
      { What: "Didn't pay", Visits: got.filter((v) => v.pay_method === "none").length, "Amount (JD)": 0 },
      { What: "Total donations", Visits: got.length, "Amount (JD)": got.reduce((n, v) => n + Number(v.amount || 0), 0) },
      { What: "Expenses", Visits: "", "Amount (JD)": seasonExpenses() },
      { What: "Net income", Visits: "", "Amount (JD)": got.reduce((n, v) => n + Number(v.amount || 0), 0) - seasonExpenses() },
      { What: "Not recorded yet (days so far)", Visits: sv.filter((v) => ["new", "confirmed"].includes(v.status) && v.day <= todayJo()).length, "Amount (JD)": "" }]), "Payments");
    // Expenses: one row per day and car, with that car's donations and net.
    const ex = (S.expenses || []).filter((x) => inSeason(x.day)).sort((a, b) => a.day.localeCompare(b.day) || (carById(a.car_id)?.sort ?? 0) - (carById(b.car_id)?.sort ?? 0));
    const carGave = (x) => got.filter((v) => v.day === x.day && (isMulti(x.day) ? v.car_id === x.car_id : true)).reduce((n, v) => n + Number(v.amount || 0), 0);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ex.length ? ex.map((x) => ({ Day: dayShort(x.day), Date: x.day, Car: carById(x.car_id)?.name || "",
      "Donations (JD)": carGave(x), "Expenses (JD)": Number(x.amount), "Net (JD)": carGave(x) - Number(x.amount) })) : [{ Day: "No expenses yet" }]), "Expenses");
    XLSX.writeFile(wb, `santa-december-${year()}-${todayJo()}.xlsx`);
    logEvent("exported", "Exported December visits to Excel");
  }

  // ===== Setup (the same layout as Christmas Eve's) =====
  function viewSetup() {
    const s = S.settings;
    $("main").innerHTML = intro("Setup", "The usual December day: Car 1 on these hours. To add cars, set drivers or change a car's hours, open the day from the Calendar and use its settings. Changes here never delete bookings.") + `
    <div class="panel"><h3>The season and the usual hours</h3>
      <div class="g2 g2-phone">
        <label class="f"><span>Year (bookings cover 1 to 31 December)</span><input type="number" min="2025" max="2100" id="s-season_year" value="${s.season_year}"></label>
        <label class="f"><span>Minutes per visit (including driving)</span><input type="number" min="5" id="s-slot_minutes" value="${s.slot_minutes}"></label>
        <label class="f"><span>First visit starts</span><input type="time" id="s-start_time" value="${hhmm(s.start_time)}"></label>
        <label class="f"><span>Last visit ends</span><input type="time" id="s-end_time" value="${hhmm(s.end_time)}"></label>
        <label class="f"><span>Visits each car can do at the same time</span><input type="number" min="0" id="s-default_capacity" value="${s.default_capacity}"></label>
        <label class="f"><span>Stop online bookings this many days before</span><input type="number" min="0" id="s-cutoff_days" value="${s.cutoff_days}"></label>
        <label class="f"><span>Phone number shown to families</span><input id="s-contact_phone" value="${esc(s.contact_phone)}" inputmode="tel"></label>
      </div>
      <label class="row"><input type="checkbox" id="s-requests_open" ${s.requests_open ? "checked" : ""}> The booking page is open to families</label>
      <div><button class="btn primary" id="save-settings">Save</button></div>
    </div>
    <div class="panel"><h3>Days not running</h3>
      <p class="muted" style="margin:0">Tap a day to close it (struck through) or open it again. Families can't choose a closed day.</p>
      <div class="daypick">${seasonDays().map((d) => isEve(d)
        ? `<button class="eve" disabled title="Christmas Eve has its own admin">24<small>Eve</small></button>`
        : `<button data-toggle="${d}" aria-pressed="${dayInfo(d).open}">${Number(d.slice(8))}<small>${fmt(d, { weekday: "short" })}</small></button>`).join("")}</div>
    </div>
    <div class="panel"><h3>Areas</h3>
      <p class="muted help" style="margin:0">December's own list (Christmas Eve keeps its own). The area only tells the driver where the family is; it never limits the times or the car. Untick Shown to hide an area from the booking page; Delete is only for an area with no bookings.</p>
      ${!S.areas.some((a) => a.active) ? `<div class="note">No areas yet. Add at least one so families can book.</div>` : ""}
      <div class="area-list fold">${sortAreas().map((a) => `<div class="area-row${a.active ? "" : " off"}">
        <input data-area="${a.id}" data-k="name_en" value="${esc(a.name_en)}" aria-label="Area name">
        <label class="area-shown" title="Shown on the booking page"><input type="checkbox" data-area="${a.id}" data-k="active" ${a.active ? "checked" : ""}> Shown</label>
        <button class="area-del" data-del-area="${a.id}" aria-label="Delete ${esc(a.name_en)}" title="Delete">×</button></div>`).join("")}</div>
      ${S.areas.length > 6 ? `<button class="btn small fold-more" data-fold>Show all ${S.areas.length} areas</button>` : ""}
      <div class="row"><input id="area-new" placeholder="New area, e.g. Swefieh" style="flex:1;min-width:180px"><button class="btn" id="area-add">+ Add an area</button></div>
    </div>
    ${demo ? `<div class="panel"><h3>Demo data</h3><p class="muted" style="margin:0">This is sample data kept in this browser only. Start it again from scratch:</p><div><button class="btn danger" id="demo-reset">Reset the demo</button></div></div>` : ""}`;

    $("main").querySelectorAll("p.help").forEach((el) => (el.onclick = () => el.classList.toggle("open")));
    $("main").querySelectorAll("[data-fold]").forEach((el) => (el.onclick = () => { el.closest(".panel").querySelector(".fold").classList.add("open"); el.remove(); }));
    $("save-settings").onclick = async () => {
      const patch = { contact_phone: $("s-contact_phone").value.trim(), start_time: $("s-start_time").value, end_time: $("s-end_time").value, requests_open: $("s-requests_open").checked };
      for (const k of ["season_year", "slot_minutes", "default_capacity", "cutoff_days"]) patch[k] = Math.max(0, Math.floor(Number($("s-" + k).value)));
      if (!patch.start_time || !patch.end_time || tmin(patch.end_time) <= tmin(patch.start_time)) return toast("The last visit must end after the first one starts.");
      if (patch.slot_minutes < 5) return toast("Minutes per visit must be at least 5.");
      if (!(patch.season_year >= 2025 && patch.season_year <= 2100)) return toast("Check the year.");
      if (patch.season_year !== s.season_year && !confirm(`Switch to December ${patch.season_year}? December ${s.season_year}'s bookings stay saved as history.`)) return;
      // A car on the usual hours with a booking outside the new ones keeps hours that cover it, on that day only.
      const old = { ...S.settings }, stretch = [];
      Object.assign(S.settings, patch);
      for (const d of visitDays().filter((x) => x >= todayJo())) for (const l of T.lanes(d)) {
        const mine = booked(d).filter((v) => v.visit_time && (l.key === 0 || v.car_id === l.key));
        if (!mine.length || !l.car) continue;
        const a = Math.min(...mine.map((v) => tmin(v.visit_time))), z = Math.max(...mine.map((v) => (v.until_time ? tmin(v.until_time) : tmin(v.visit_time) + patch.slot_minutes)));
        const p = {};
        if (a < l.a) p.start_time = fromMin(a);
        if (z > l.z) p.end_time = fromMin(z);
        if (Object.keys(p).length) stretch.push({ d, car: l.car, p, text: `${dayShort(d)} ${l.car.name} ${shortClock(p.start_time || fromMin(l.a))} to ${shortClock(p.end_time || fromMin(l.z))}` });
      }
      Object.assign(S.settings, old);
      if (stretch.length && !confirm(`Some bookings are outside the new hours, so on their day the car keeps hours that cover them: ${stretch.map((x) => x.text).join(", ")}. Save?`)) return;
      const { error } = await sb.from("dec_settings").update(patch).eq("id", 1);
      if (error) return toast("Not saved: " + error.message);
      Object.assign(S.settings, patch);
      for (const x of stretch) await saveDayCar(x.d, x.car.id, x.p);
      toast(stretch.length ? `Settings saved. ${plural(stretch.length, "day")} kept longer hours for their bookings.` : "Settings saved");
      render();
    };
    $("main").querySelectorAll("[data-toggle]").forEach((el) => (el.onclick = () => {
      const d = el.dataset.toggle, open = !dayInfo(d).open;
      if (!open && visitsOn(d).some((v) => ["new", "confirmed"].includes(v.status))
        && !confirm(`${dayLong(d)} has bookings. Close it anyway? They stay as they are; only new bookings stop.`)) return;
      saveDay(d, { open });
    }));
    const cast = (el) => el.type === "checkbox" ? el.checked : el.value.trim();
    $("main").querySelectorAll("[data-area]").forEach((el) => (el.onchange = async () => {
      const id = Number(el.dataset.area), v = cast(el);
      if (el.dataset.k === "name_en" && !v) { el.value = areaById(id).name_en; return toast("An area needs a name."); }
      const { error } = await sb.from("dec_areas").update({ [el.dataset.k]: v }).eq("id", id);
      if (error) return toast("Not saved: " + error.message);
      areaById(id)[el.dataset.k] = v;
      toast("Saved");
      if (el.dataset.k === "name_en" || el.dataset.k === "active") render();
    }));
    const bookedOn = async (col, id) => {
      const { count, error } = await sb.from("dec_visits").select("id", { count: "exact", head: true }).eq(col, id);
      return error ? { error } : { count: count || 0 };
    };
    $("main").querySelectorAll("[data-del-area]").forEach((el) => (el.onclick = async () => {
      const a = areaById(Number(el.dataset.delArea)); if (!a) return;
      const r = await bookedOn("area_id", a.id);
      if (r.error) return toast("Couldn't check: " + r.error.message);
      if (r.count) return toast(`${a.name_en} has ${plural(r.count, "booking")} (cancelled ones count too). Untick Shown to hide it instead.`);
      if (!confirm(`Delete the area ${a.name_en}?`)) return;
      const { error } = await sb.from("dec_areas").delete().eq("id", a.id);
      if (error) return toast("Not deleted: " + error.message);
      S.areas = S.areas.filter((x) => x.id !== a.id);
      toast(`${a.name_en} deleted`); render();
    }));
    const addArea = async () => {
      const name = $("area-new").value.trim();
      if (!name) return toast("Write the area's name.");
      if (S.areas.some((a) => a.name_en.toLowerCase() === name.toLowerCase())) return toast(`${name} is already on the list.`);
      const { data, error } = await sb.from("dec_areas").insert({ name_en: name, active: true, sort: 10 }).select().single();
      if (error) return toast("Not added: " + error.message);
      S.areas.push(data); toast(`Added ${name}`); render();
    };
    $("area-add").onclick = addArea;
    $("area-new").onkeydown = (e) => { if (e.key === "Enter") addArea(); };
    if ($("demo-reset")) $("demo-reset").onclick = () => { if (confirm("Start the demo again with fresh sample data?")) window.SantaDecDemo.reset(); };
  }

  // ===== Activity log (owners) =====
  const FIELD = {
    day: "day", preferred_time: "time asked for", visit_time: "time", until_time: "until", car_id: "car", area_id: "area", kind: "type",
    maps_link: "Google Maps link", address_details: "address", team_notes: "team notes", reminded_at: "reminder sent", open: "running", pay_method: "paid by", amount: "amount (JD)", pay_plan: "said they'd pay by",
    start_time: "hours from", end_time: "hours to", slot_minutes: "minutes per visit", default_capacity: "visits at the same time", driver: "driver", phone: "phone", sort: "column position", capacity: "places", blocked: "blocked", season_year: "year", cutoff_days: "cutoff (days)",
    requests_open: "booking page open", contact_phone: "contact phone", name_en: "name", active: "shown",
  };
  const HIDE = new Set(["id", "ref", "created_at", "updated_at", "updated_by"]);
  function fieldValue(k, v) {
    if (v == null || v === "") return "-";
    if (k === "day") return dayShort(v);
    if (k === "car_id") return carName(v);
    if (k === "area_id") return areaName(v);
    if (k === "status") return STATUS[v] || v;
    if (k === "kind") return KIND[v] || v;
    if (k === "pay_method" || k === "pay_plan") return PAY[v] || v;
    if (k === "amount") return jd(v);
    if (k === "reminded_at") return dateTime(v);
    if (/_time$/.test(k)) return tclock(v);
    if (typeof v === "boolean") return v ? "yes" : "no";
    return String(v);
  }
  function logSentence(r) {
    const c = r.changes || {}, lbl = `<b>${esc(r.label || "")}</b>`, keys = Object.keys(c);
    switch (r.entity) {
      case "december visit":
        if (r.action === "created") return r.actor === "Website" ? `booked on the website: ${lbl}` : `added a booking: ${lbl}`;
        if (r.action === "deleted") return `deleted the booking ${lbl}`;
        if (keys.length === 1 && c.reminded_at) return `sent a reminder to ${lbl}`;
        if (c.status && ["done", "cancelled"].includes(c.status[1]) && c.pay_method) return `marked ${lbl} as <b>${STATUS[c.status[1]]}</b> (${esc(c.pay_method[1] === "none" ? "didn't pay" : `${jd(c.amount?.[1])}, ${PAY[c.pay_method[1]]}`)})`;
        if (c.status && c.status[0] === "done" && c.pay_method && !c.pay_method[1]) return `cleared the payment for ${lbl} (back to <b>${esc(STATUS[c.status[1]] || c.status[1])}</b>)`;
        if (!c.status && (c.amount || c.pay_method)) return `changed the payment for ${lbl}`;
        if (keys.length === 1 && c.status) return `marked ${lbl} as <b>${esc(STATUS[c.status[1]] || c.status[1])}</b>`;
        if (c.day) return `moved ${lbl} to ${esc(dayShort(c.day[1]))}`;
        if (c.status && c.status[1] === "confirmed") return `confirmed ${lbl}`;
        if (keys.length === 1 && c.car_id) return `put ${lbl} in ${esc(fieldValue("car_id", c.car_id[1]))}`;
        return `changed ${lbl}`;
      case "december day": return `changed the settings for ${lbl}`;
      case "december day car": return `changed the cars for ${lbl}`;
      case "december day area": return r.action === "deleted" ? `removed an area from a day: ${lbl}` : `limited a day's areas: ${lbl}`;
      case "december car crew": return `changed the crew for ${lbl}`;
      case "december expense": return r.action === "deleted" ? `cleared the expenses for ${lbl}` : `set the expenses for ${lbl} to <b>${esc(jd(Array.isArray(c.amount) ? c.amount[1] : c.amount))}</b>`;
      case "december time slot": return `changed a time slot: ${lbl}`;
      case "december car": return r.action === "created" ? `added ${lbl}` : r.action === "deleted" ? `removed ${lbl}` : `changed ${lbl}`;
      case "december area": return r.action === "created" ? `added the area ${lbl}` : r.action === "deleted" ? `deleted the area ${lbl}` : `changed the area ${lbl}`;
      case "december settings": return "changed the December settings";
      default: return `${esc(r.action)} ${lbl}`;
    }
  }
  // A crew change in the log, as the crew now is: "Driver: Santa · With: George (Elf), Maya (Mama Santa)".
  const crewLog = (c) => {
    const ppl = (Array.isArray(c.people) ? c.people : []).map((x) => (x.role ? `${x.name} (${x.role})` : x.name)).join(", ");
    return `<div>${[c.driver_role ? `Driver's role: <b>${esc(c.driver_role)}</b>` : "", ppl ? `With: <b>${esc(ppl)}</b>` : ""].filter(Boolean).join(" · ") || "No crew"}</div>`;
  };
  function logDetails(r) {
    const c = r.changes;
    if (!c) return "";
    if (r.entity === "december car crew") return r.action === "deleted" ? "" : crewLog(c);
    if (r.action === "changed") return Object.entries(c).filter(([k, [a, z]]) => !HIDE.has(k) && fieldValue(k, a) !== fieldValue(k, z))
      .map(([k, [a, z]]) => `<div>${esc(FIELD[k] || k.replace(/_/g, " "))}: <span class="muted">${esc(fieldValue(k, a))}</span> → <b>${esc(fieldValue(k, z))}</b></div>`).join("");
    const keys = r.entity === "december visit" ? ["day", "preferred_time", "kind", "phone", "area_id", "pay_plan"] : Object.keys(c).filter((k) => !HIDE.has(k));
    return `<div>${keys.filter((k) => c[k] != null && c[k] !== "").map((k) => `${esc(FIELD[k] || k.replace(/_/g, " "))}: <b>${esc(fieldValue(k, c[k]))}</b>`).join(" · ")}</div>`;
  }
  async function loadLog(older) {
    let q = sb.from("dec_activity_log").select("*").order("id", { ascending: false }).limit(300);
    if (older && S.log?.length) q = q.lt("id", S.log[S.log.length - 1].id);
    const { data, error } = await q;
    if (error) { toast("Couldn't load the activity log: " + error.message); return; }
    // Prints and downloads aren't shown (older ones are still in the database).
    const rows = (data || []).filter((r) => r.action !== "printed");
    S.log = older ? S.log.concat(rows) : rows;
    S.logMore = data.length === 300;
    render();
  }
  function viewActivity() {
    if (!S.log) { $("main").innerHTML = intro("Activity log", "Loading…"); loadLog(); return; }
    const q = S.logQ.trim().toLowerCase();
    const rows = S.log.filter((r) => !q || [r.label, r.actor, r.action, JSON.stringify(r.changes || {})].join(" ").toLowerCase().includes(q));
    const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
    let last = "", html = "";
    for (const r of rows) {
      const d = day(r.at);
      if (d !== last) { html += `<h3 class="logday">${esc(d)}</h3>`; last = d; }
      const det = logDetails(r);
      html += `<div class="logrow ${r.action}"><span class="logtime num">${esc(timeJo(r.at))}</span>
        <div><div><b class="${r.actor === "Website" ? "web" : ""}">${esc(r.actor === "Website" ? "Website visitor" : r.actor)}</b> ${logSentence(r)}</div>${det ? `<div class="logdet">${det}</div>` : ""}</div></div>`;
    }
    $("main").innerHTML = intro("Activity log", "Every December change, newest first: who did it, what changed, and when (Jordan time). Nobody can edit or delete this log.") + `
      <div class="row"><input class="grow" id="log-q" type="search" placeholder="Search names, D-numbers, changes…" value="${esc(S.logQ)}"><button class="btn" id="log-refresh">Refresh</button></div>
      <div class="panel" style="gap:0">${html || `<div class="empty" style="border:0">Nothing yet.</div>`}</div>
      ${S.logMore ? `<div><button class="btn" id="log-older">Load older activity</button></div>` : ""}`;
    $("log-q").oninput = (e) => { S.logQ = e.target.value; const pos = e.target.selectionStart; render(); $("log-q").focus(); $("log-q").setSelectionRange(pos, pos); };
    $("log-refresh").onclick = () => loadLog();
    if ($("log-older")) $("log-older").onclick = () => loadLog(true);
  }

  // ---------- Overlays ----------
  function overlay(kind, title, body, footer, wire) {
    $("overlay").innerHTML = `<div class="scrim" id="scrim"></div>
      <section class="${kind}" role="dialog" aria-modal="true" aria-label="${title.replace(/<[^>]*>/g, "").replace(/"/g, "")}">
        <header><h2>${title}</h2><button class="btn small" id="ov-x" aria-label="Close">✕</button></header>
        <div class="body">${body}</div>${footer ? `<footer>${footer}</footer>` : ""}</section>`;
    const close = () => { $("overlay").innerHTML = ""; document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    $("scrim").onclick = close; $("ov-x").onclick = close;
    wire && wire(close);
    return close;
  }
  const modal = (t, b, f, w) => overlay("modal", t, b, f, w);

  function searchModal() {
    modal("Search", `<input class="search" id="s-q" type="search" placeholder="Name, phone, D-number or area" autocomplete="off"><div class="results" id="s-res"></div>`, "", (close) => {
      const draw = () => {
        const q = $("s-q").value.trim().toLowerCase(), digits = q.replace(/\D/g, "").replace(/^(00962|962)/, "0");
        if (!q) { $("s-res").innerHTML = `<p class="muted" style="margin:0">Type to search every December booking.</p>`; return; }
        const hits = S.visits.filter((v) => [v.ref, v.name, v.phone, areaName(v.area_id), v.notes].join(" ").toLowerCase().includes(q)
          || (digits.length >= 3 && String(v.phone).replace(/\D/g, "").replace(/^962/, "0").includes(digits)))
          .sort((a, b) => b.day.localeCompare(a.day) || byTime(a, b)).slice(0, 60);
        $("s-res").innerHTML = hits.map((v) => `<button class="result" data-r="${v.id}"><b>${esc(v.name)}</b><span class="pill ${v.status}">${STATUS[v.status]}</span>
          <span class="meta">${esc(dayShort(v.day))}${v.day.startsWith(year() + "-") ? "" : " " + v.day.slice(0, 4)} · ${esc(whenText(v))} · ${esc(areaName(v.area_id))} · ${esc(v.phone)} · ${esc(v.ref)}</span></button>`).join("")
          || `<p class="muted" style="margin:0">Nothing matches.</p>`;
        $("s-res").querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { close(); openVisit(b.dataset.r); }));
      };
      $("s-q").oninput = draw;
      draw();
      $("s-q").focus();
    });
  }
  document.querySelectorAll(".js-find").forEach((b) => (b.onclick = searchModal));
  document.querySelectorAll(".js-add").forEach((b) => (b.onclick = () => quickAdd()));

  // Fields shared by "Add visit" and the visit drawer.
  const kindSeg = (p, kind) => `<div class="seg" id="${p}-kind">${Object.entries(KIND).map(([k, t]) => `<button type="button" data-kind="${k}" aria-pressed="${k === kind}">${t === "Event" ? "Event (company, school, party)" : "Home visit"}</button>`).join("")}</div>`;
  function wireSeg(id, attr, onPick) {
    $(id).querySelectorAll(`[data-${attr}]`).forEach((b) => (b.onclick = () => {
      $(id).querySelectorAll(`[data-${attr}]`).forEach((x) => x.setAttribute("aria-pressed", x === b));
      onPick && onPick(b.dataset[attr]);
    }));
  }
  const segValue = (id, attr) => $(id).querySelector(`[data-${attr}][aria-pressed=true]`)?.dataset[attr];

  // Add a booking (phone bookings, including inside the cutoff), like Christmas Eve's "+ Add booking".
  function quickAdd(preset = {}) {
    const today = todayJo();
    const start = preset.day || (S.tab === "day" && S.day) || visitDays().find((d) => d >= today && dayInfo(d).open) || visitDays()[0];
    modal("Add a booking", `
      <p class="muted" style="margin:0">For families who call. Fields with * are required; the Google Maps link can be added later.</p>
      <div class="sec"><h3>Visit</h3>
        <div class="visit-box">
          <div class="g2">
            <label class="f"><span>Day *</span><select id="q-day">${dayOptions(start)}</select></label>
            <div id="q-car-box"></div>
            <label class="f"><span>Time *</span><select id="q-slot"></select></label>
            <label class="f"><span>Until (events, optional)</span><input type="time" id="q-until"></label>
          </div>
          <div class="row"><button type="button" class="btn small" id="q-best">Pick the best free place</button></div>
          <div id="q-warn"></div>
        </div>
      </div>
      <div class="f"><span>Status *</span><div class="seg" id="q-status"><button type="button" class="new" data-st="new" aria-pressed="false">To call</button><button type="button" class="confirmed" data-st="confirmed" aria-pressed="true">Confirmed</button></div></div>
      <div class="f"><span>Type *</span>${kindSeg("q", "home")}</div>
      <label class="f"><span>How will they pay? *</span><select id="q-plan"><option value="">Choose…</option>${Object.entries(PAY).filter(([k]) => k !== "none").map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select></label>
      <div class="sec"><h3>Family</h3>
        <div class="g2">
          <label class="f"><span>Name *</span><input id="q-name" autocomplete="off" placeholder="Family or organisation"></label>
          <label class="f"><span>Mobile *</span><input id="q-phone" inputmode="tel" placeholder="07X XXX XXXX"></label>
          <label class="f"><span>Area *</span><select id="q-area">${areaOptions(null)}</select></label>
          <label class="f"><span>Google Maps link</span><input id="q-maps" placeholder="Paste the link they sent"></label>
        </div>
        <label class="f"><span>Building, floor &amp; directions</span><input id="q-address"></label>
        <label class="f"><span>Their notes</span><textarea id="q-notes" rows="2" placeholder="e.g. Company party, about 40 children, Santa for 1 hour"></textarea></label>
        <label class="f"><span>Team notes (families never see this)</span><textarea id="q-team" rows="2"></textarea></label>
      </div>`,
      `<button class="btn primary" id="q-save">Add booking</button><button class="btn" id="q-x">Cancel</button>`, (close) => {
        $("q-x").onclick = close;
        const key = () => { const d = $("q-day").value; return isMulti(d) ? (Number($("q-car")?.value) || "none") : 0; };
        const drawCar = (sel) => {
          const d = $("q-day").value;
          $("q-car-box").innerHTML = isMulti(d) ? `<label class="f"><span>Car *</span><select id="q-car">${carOptions(d, sel, $("q-slot")?.value, $("q-area")?.value)}</select></label>` : "";
          $("q-car")?.addEventListener("change", () => { drawSlots($("q-slot").value); warn(); });
        };
        const drawSlots = (sel) => { $("q-slot").innerHTML = slotOptions($("q-day").value, key(), sel); };
        const warn = () => {
          const w = [], t = $("q-slot").value, d = $("q-day").value;
          if (isMulti(d) && key() === "none") w.push("Choose a car.");
          if (t) { const why = roomFor({ id: null }, d, key(), t, $("q-until").value || null); if (why) w.push(why); }
          if ($("q-until").value && t && tmin($("q-until").value) <= tmin(t)) w.push("Until must be after the time.");
          if (!dayInfo(d).open) w.push(`${dayShort(d)} is set to not running.`);
          const an = areaNote(d, $("q-area").value);
          $("q-warn").innerHTML = (w.concat(an ? [an] : [])).map((x) => `<div class="note">${esc(x)}</div>`).join("");
          return w;
        };
        drawCar(preset.car || null);
        drawSlots(preset.time || "");
        $("q-day").onchange = () => { drawCar(null); drawSlots(""); warn(); };
        $("q-area").addEventListener("change", warn);
        $("q-slot").onchange = warn;
        $("q-until").onchange = warn;
        $("q-best").onclick = () => {
          const d = $("q-day").value;
          const want = $("q-slot").value ? tmin($("q-slot").value) : null;
          const opts = T.slotList(d).map((m) => ({ m, k: T.homeLane(d, m, $("q-area").value) }))
            .filter((x) => x.k != null).sort((a, b) => (want == null ? a.m - b.m : Math.abs(a.m - want) - Math.abs(b.m - want) || a.m - b.m));
          if (!opts.length) return toast("No free place on this day.");
          if (isMulti(d)) { drawCar(opts[0].k); }
          drawSlots(fromMin(opts[0].m)); warn();
        };
        wireSeg("q-status", "st");
        wireSeg("q-kind", "kind");
        warn();
        $("q-name").focus();
        let saving = false;
        $("q-save").onclick = async () => {
          if (saving) return;
          const d = $("q-day").value, t = $("q-slot").value || null, until = $("q-until").value || null;
          const bad = [];
          const flag = (id, isBad, msg) => { $(id).classList.toggle("invalid", isBad); if (isBad) bad.push(msg); };
          flag("q-name", $("q-name").value.trim().length < 2, "name");
          flag("q-phone", $("q-phone").value.replace(/\D/g, "").length < 7, "mobile");
          flag("q-area", !$("q-area").value, "area");
          flag("q-plan", !$("q-plan").value, "how they'll pay");
          flag("q-slot", !t, "a time");
          if (isMulti(d)) flag("q-car", key() === "none", "a car");
          if (bad.length) return toast("Still needed: " + bad.join(", ") + ".");
          const w = warn();
          if (w.length) return toast(w[0]);
          saving = true;
          const row = {
            day: d, status: segValue("q-status", "st") || "confirmed", kind: segValue("q-kind", "kind") || "home",
            preferred_time: t, visit_time: t, until_time: until, car_id: isMulti(d) ? key() : T.carFor(d, 0),
            name: $("q-name").value.trim(), phone: normPhone($("q-phone").value) || $("q-phone").value.trim(), area_id: Number($("q-area").value),
            pay_plan: $("q-plan").value, maps_link: $("q-maps").value.trim(), address_details: $("q-address").value.trim(), notes: $("q-notes").value.trim(), team_notes: $("q-team").value.trim(),
          };
          const { data, error } = await sb.from("dec_visits").insert(row).select().single();
          saving = false;
          if (error) return toast("Not added: " + error.message);
          S.visits.push(data);
          close();
          toast(`Added ${data.name} (${data.ref}) on ${dayShort(d)}`);
          render();
        };
      });
  }

  // The booking drawer: the same as Christmas Eve's (status, visit, family, more), plus the day.
  async function openVisit(id) {
    const v = visitById(id);
    if (!v) return;
    const start = { ...v };
    let status = v.status;
    const wa = waNumber(v.phone);
    // The WhatsApp confirmation: the day, a half-hour window (or the event's hours), the booking number,
    // and a request for the location pin if there isn't one. No time yet = a plain WhatsApp chat.
    const when = v.until_time ? `from ${tclock(v.visit_time)} until ${tclock(v.until_time)}` : v.visit_time ? `between ${label(v.visit_time).replace(" to ", " and ")}` : "";
    const confirmMsg = v.visit_time && ["new", "confirmed"].includes(v.status) ? `Hi ${v.name}! 🎅\n\nThis is the ${ORG}. We're happy to confirm Santa's visit on ${dayLong(v.day)}, ${when}.\n\nYour booking number: ${v.ref}`
      + (mapsLink(v) ? "" : "\n\nPlease send us your location pin here so Santa can find you.") + "\n\nIf anything changes, just reply to this message." : "";
    overlay("drawer", `${esc(v.name)} <span class="muted" style="font-weight:400">· ${esc(v.ref)}</span>`, `
      <div class="row">
        <a class="btn small" href="tel:${esc(v.phone)}">Call ${esc(v.phone)}</a>
        ${wa ? `<a class="btn small" target="_blank" rel="noopener" href="${waLink(v.phone, confirmMsg)}">${confirmMsg ? "WhatsApp confirmation" : "WhatsApp"}</a>` : ""}
        ${mapsLink(v) ? `<a class="btn small" target="_blank" rel="noopener" href="${esc(mapsLink(v))}">Open map</a>` : ""}
      </div>
      ${!mapsLink(v) && v.status !== "done" ? `<div>${noMapTag}</div>` : ""}
      <div class="sec"><h3>Status</h3>
        ${status === "done" ? `<p style="margin:0"><span class="pill done">Visited</span> <span class="muted">To undo it, clear the payment on the Donations page.</span></p>`
          : `<div class="seg" id="d-status">${Object.entries(STATUS).filter(([k]) => k !== "done").map(([k, t]) => `<button type="button" class="${k}" data-st="${k}" aria-pressed="${k === status}">${t}</button>`).join("")}</div>`}
      </div>
      <div class="sec"><h3>Visit</h3>
        <div class="visit-box">
          <div class="g2">
            <label class="f"><span>Day</span><select id="d-day">${dayOptions(v.day)}${inSeason(v.day) ? "" : `<option value="${v.day}" selected>${esc(dayShort(v.day))} ${v.day.slice(0, 4)}</option>`}</select></label>
            <div id="d-car-box"></div>
            <label class="f"><span>Time</span><select id="d-slot"></select></label>
            <label class="f"><span>Until (events, optional)</span><input type="time" id="d-until" value="${hhmm(v.until_time)}"></label>
          </div>
          <div class="row"><button class="btn small" id="d-best">Pick the best free place</button><button class="btn small" id="d-move">Move on the schedule</button></div>
          <div id="d-warn"></div>
        </div>
      </div>
      <div class="sec"><h3>Family</h3>
        <div class="f"><span>Type</span>${kindSeg("d", v.kind)}</div>
        <div class="g2">
          <label class="f"><span>Name</span><input id="d-name" value="${esc(v.name)}"></label>
          <label class="f"><span>Mobile</span><input id="d-phone" value="${esc(v.phone)}" inputmode="tel"></label>
          <label class="f"><span>Area</span><select id="d-area">${areaOptions(v.area_id)}</select></label>
        </div>
        <label class="f"><span>Family's notes</span><textarea id="d-notes" rows="2">${esc(v.notes)}</textarea></label>
      </div>
      <div class="sec"><h3>Location</h3>
        <label class="f"><span>Google Maps link</span><input id="d-maps" value="${esc(v.maps_link)}" placeholder="Paste the link they sent"></label>
        <label class="f"><span>Building, floor &amp; directions</span><input id="d-address" value="${esc(v.address_details)}"></label>
      </div>
      <div class="sec" id="d-pay-sec"><h3>Payment</h3>
        <label class="f"><span>They said they'd pay by</span><select id="d-plan"><option value="">Not said</option>${Object.entries(PAY).filter(([k]) => k !== "none").map(([k, t]) => `<option value="${k}" ${v.pay_plan === k ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <p class="muted" style="margin:0;font-size:13.5px">${v.status === "cancelled" ? "Cancelled." : paidText(v) && v.status !== "done" ? `Prepaid: <b>${esc(paidText(v))}</b>. Mark them visited on the Donations page from ${esc(dayShort(v.day))}.` : paidText(v) ? `Paid: <b>${esc(paidText(v))}</b>. To change it, use the Donations page.` : `Not paid yet. Record it on the <button type="button" class="btn link" id="d-paypage">Donations page</button>: that marks the visit Visited.`}</p>
      </div>
      <details class="more"><summary>More: team notes, wanted time, history</summary><div>
        <label class="f"><span>Team notes (families never see this)</span><textarea id="d-team" rows="2">${esc(v.team_notes)}</textarea></label>
        <p class="muted" style="margin:0">Time they asked for: ${v.preferred_time ? esc(tclock(v.preferred_time)) : "-"} · Booked ${esc(dateTime(v.created_at))}${v.updated_by === "Website" ? " on the website" : ""}</p>
        <div class="history" id="d-history"><span class="muted">Loading history…</span></div>
        <div><button class="btn small danger" id="d-delete">Delete this booking for good</button></div>
      </div></details>`,
      `<button class="btn primary" id="d-save">Save changes</button><button class="btn" id="d-cancel">Close</button>`,
      async (close) => {
        $("d-cancel").onclick = close;
        const day = () => $("d-day").value;
        const key = () => (isMulti(day()) ? (Number($("d-car")?.value) || "none") : 0);
        const drawCar = (sel) => {
          $("d-car-box").innerHTML = isMulti(day()) ? `<label class="f"><span>Car</span><select id="d-car">${carOptions(day(), sel, $("d-slot")?.value || v.visit_time, $("d-area")?.value)}</select></label>` : "";
          $("d-car")?.addEventListener("change", () => { drawSlots($("d-slot").value); warn(); });
        };
        const drawSlots = (sel) => { $("d-slot").innerHTML = slotOptions(day(), key(), sel, v.id); };
        const warn = () => {
          const w = [], t = $("d-slot").value, until = $("d-until").value || null;
          if (ACTIVE.includes(status) && !t) w.push("Choose a time.");
          if (ACTIVE.includes(status) && isMulti(day()) && key() === "none") w.push("Choose a car.");
          if (ACTIVE.includes(status) && t) { const why = roomFor(v, day(), key(), t, until); if (why) w.push(why); }
          if (until && t && tmin(until) <= tmin(t)) w.push("Until must be after the time.");
          if ($("d-phone").value && !normPhone($("d-phone").value)) w.push("The mobile number doesn't look like a Jordanian number.");
          const an = areaNote(day(), $("d-area").value);
          $("d-warn").innerHTML = (w.concat(an ? [an] : [])).map((x) => `<div class="note">${esc(x)}</div>`).join("");
          return w;
        };
        drawCar(v.car_id);
        drawSlots(v.visit_time);
        $("d-day").onchange = () => { drawCar(null); drawSlots($("d-slot").value); warn(); };
        $("d-slot").onchange = warn;
        $("d-until").onchange = warn;
        $("d-phone").onchange = warn;
        $("d-area").addEventListener("change", warn);
        if ($("d-paypage")) $("d-paypage").onclick = () => { close(); payFor(v); };
        $("d-status")?.querySelectorAll("[data-st]").forEach((el) => (el.onclick = () => {
          status = el.dataset.st;
          $("d-status").querySelectorAll("[data-st]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.st === status));
          warn();
        }));
        wireSeg("d-kind", "kind");
        $("d-best").onclick = () => {
          const d = day();
          const keep = S.visits; S.visits = S.visits.filter((x) => x.id !== v.id);
          const want = $("d-slot").value ? tmin($("d-slot").value) : v.preferred_time ? tmin(v.preferred_time) : null;
          const opts = T.slotList(d).map((m) => ({ m, k: T.homeLane(d, m, $("d-area").value) })).filter((x) => x.k != null)
            .sort((a, b) => (want == null ? a.m - b.m : Math.abs(a.m - want) - Math.abs(b.m - want) || a.m - b.m));
          S.visits = keep;
          if (!opts.length) return toast("No free place on this day.");
          if (isMulti(d)) drawCar(opts[0].k);
          drawSlots(fromMin(opts[0].m)); warn();
        };
        $("d-move").onclick = () => { close(); S.moving = v.id; S.day = v.day; S.tab = "day"; render(); scrollTo(0, 0); };
        warn();
        $("d-save").onclick = async () => {
          const w = warn().filter((x) => !/Jordanian/.test(x));
          if (w.length) return toast(w[0]);
          const d = day(), t = $("d-slot").value || null;
          const patch = {
            pay_plan: $("d-plan").value || null,
            status, day: d, visit_time: t, until_time: $("d-until").value || null,
            car_id: isMulti(d) ? (key() === "none" ? null : key()) : (v.day === d && v.car_id ? v.car_id : T.carFor(d, 0)),
            kind: segValue("d-kind", "kind") || v.kind,
            name: $("d-name").value.trim(), phone: normPhone($("d-phone").value) || $("d-phone").value.trim(),
            area_id: Number($("d-area").value) || null, maps_link: $("d-maps").value.trim(), address_details: $("d-address").value.trim(),
            notes: $("d-notes").value.trim(), team_notes: $("d-team").value.trim(),
          };
          if (patch.name.length < 2) return toast("Add the name.");
          // Only send what changed here, so a teammate's edit made meanwhile isn't overwritten.
          const norm = (k, x) => (/_time$/.test(k) ? hhmm(x) || null : x === "" || x === undefined ? null : x);
          for (const k of Object.keys(patch)) if (norm(k, patch[k]) === norm(k, start[k])) delete patch[k];
          if (!Object.keys(patch).length) return close();
          if (patch.status === "cancelled" && v.pay_method && v.pay_method !== "none"
            && !confirm(`${v.name} prepaid ${paidText(v)}. Cancelled bookings don't count on the Donations page, so this money drops out of the totals. Cancel anyway?`)) return;
          if (await update(v, patch)) close();
        };
        $("d-delete").onclick = async () => {
          if (!confirm(`Delete ${v.name}'s booking for good? To keep a record, set the status to Cancelled instead.`)) return;
          const { error } = await sb.from("dec_visits").delete().eq("id", v.id);
          if (error) return toast("Not deleted: " + error.message);
          S.visits = S.visits.filter((x) => x.id !== v.id);
          close(); render(); toast("Deleted");
        };
        const { data } = await sb.from("dec_visit_history").select("*").eq("visit_id", v.id).order("at", { ascending: false });
        if (!$("d-history")) return;
        $("d-history").innerHTML = (data || []).map((r) => `<div><span class="muted">${esc(dateTime(r.at))} · ${esc(r.by_name)}</span><br>${Object.entries(r.changes)
          .filter(([k]) => !HIDE.has(k)).map(([k, [a, z]]) => `${esc(FIELD[k] || k.replace(/_/g, " "))}: ${esc(fieldValue(k, a))} → <b>${esc(fieldValue(k, z))}</b>`).join("<br>")}</div>`).join("")
          + `<div><span class="muted">${esc(dateTime(v.created_at))} · ${v.updated_by === "Website" && v.status === "new" ? "booked on the website" : "added"}</span></div>`;
      });
  }

  // ---------- Requests open / closed switch ----------
  function renderGate() {
    const open = !!S.settings.requests_open;
    document.querySelectorAll(".js-gate").forEach((b) => {
      const short = b.classList.contains("js-gate-short");
      b.hidden = false;
      b.classList.toggle("open", open);
      b.classList.toggle("closed", !open);
      b.textContent = open ? (short ? "● Open" : "● Bookings open · Close") : (short ? "● Closed" : "● Bookings closed · Open");
      b.title = open ? "Families can book on the website. Tap to stop." : "Families can't book online. Tap to start again.";
    });
    document.querySelectorAll(".js-gate-hint").forEach((el) => {
      el.hidden = false;
      el.textContent = open ? "Families can book on the website now." : "The website shows “Bookings open soon”.";
    });
  }
  async function toggleGate() {
    const next = !S.settings.requests_open;
    if (!confirm(next ? "Open bookings? Families will be able to book on the website again."
      : "Close bookings? Families will see “Bookings open soon”. Existing bookings are kept.")) return;
    const { error } = await sb.from("dec_settings").update({ requests_open: next }).eq("id", 1);
    if (error) return toast("Not saved: " + error.message);
    S.settings.requests_open = next;
    toast(next ? "Bookings are open" : "Bookings are closed");
    render();
  }
  document.querySelectorAll(".js-gate").forEach((b) => (b.onclick = toggleGate));
  document.querySelectorAll(".js-xls").forEach((b) => (b.onclick = exportXls));

  // ---------- Sign in & start ----------
  async function enter() {
    const { data: ok, error } = await sb.rpc("is_admin");
    if (error || !ok) { await sb.auth.signOut(); return showLogin("This login isn't on the team list yet. Ask the owner to add it."); }
    const { data: sess } = await sb.auth.getSession();
    const email = (sess?.session?.user?.email || "").toLowerCase();
    const { data: team } = await sb.from("admins").select("*");
    S.team = team || [];
    const mine = S.team.find((t) => String(t.email).toLowerCase() === email);
    S.me = mine?.name || (email ? email.split("@")[0] : "Team");
    S.isOwner = !!mine?.is_owner;
    document.querySelectorAll('[data-tab="activity"]').forEach((el) => (el.hidden = !S.isOwner));
    document.querySelectorAll(".js-demo").forEach((el) => {
      el.hidden = !S.isOwner || demoLocal;
      el.textContent = demo ? "■ Exit demo" : "▶ Demo mode";
      el.onclick = toggleDemo;
    });
    window.__santaActor = S.me;
    document.querySelectorAll(".who").forEach((el) => (el.textContent = "Signed in as " + S.me));
    $("login-view").hidden = true;
    $("app").hidden = false;
    if (demo) {
      const tag = document.createElement("div");
      tag.className = "demo-banner";
      tag.textContent = demoLocal ? "Preview on this computer · sample data, nothing is saved to the database" : "Demo mode · sample data, real visits are not touched";
      document.querySelector(".content").prepend(tag);
    }
    if (!(await loadAll())) return;
    render();
    let t;
    sb.channel("dec-visits-live").on("postgres_changes", { event: "*", schema: "public", table: "dec_visits" },
      () => { clearTimeout(t); t = setTimeout(reloadVisits, 500); }).subscribe();
    // Demo: a request sent from the public page in another tab shows up here.
    if (demo) addEventListener("storage", (e) => { if (e.key === "santa-dec-demo-v1") reloadVisits(); });
  }
  function showLogin(msg) {
    $("app").hidden = true;
    $("login-view").hidden = false;
    $("login-err").textContent = msg || "";
    $("login-err").hidden = !msg;
    try { $("login-user").value = localStorage.getItem("santa-admin-user") || ""; } catch (e) {}
  }
  const loginEmail = (u) => (u.includes("@") ? u : `${u}@${cfg.TEAM_DOMAIN || "santa.team"}`).toLowerCase();
  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const user = $("login-user").value.trim();
    if (!user) return;
    $("login-btn").disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: loginEmail(user), password: $("login-pass").value });
    $("login-btn").disabled = false;
    if (error) return showLogin("That username or password isn't right.");
    try { localStorage.setItem("santa-admin-user", user); } catch (e) {}
    $("login-pass").value = "";
    await enter();
    logEvent("signed in", "Signed in (December)");
  });
  // Owners only: switch this tab to the sample December for presentations, and back. Real data is never touched.
  function toggleDemo() {
    try {
      if (demo) { sessionStorage.removeItem("santa-dec-demo"); sessionStorage.removeItem("santa-dec-demo-session"); }
      else sessionStorage.setItem("santa-dec-demo", "1");
    } catch (e) {}
    location.reload();
  }
  // Sign out always works: leave demo mode, tell the server (at most 4 seconds), then make this browser
  // forget the login even if the server didn't answer.
  const signOutFully = async (log) => {
    try { await Promise.race([log(), new Promise((r) => setTimeout(r, 2000))]); } catch (e) {}
    try { ["santa-demo", "santa-demo-session", "santa-dec-demo", "santa-dec-demo-session"].forEach((k) => sessionStorage.removeItem(k)); } catch (e) {}
    try { await Promise.race([sb.auth.signOut(), new Promise((r) => setTimeout(r, 4000))]); } catch (e) {}
    try { Object.keys(localStorage).filter((k) => /^sb-.*-auth-token/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch (e) {}
    location.reload();
  };
  const signOut = () => signOutFully(() => (demo ? null : logEvent("signed out", "Signed out (December)")));
  document.querySelectorAll(".js-logout").forEach((b) => (b.onclick = signOut));
  // Phone: the "More" tab opens the remaining sections.
  document.querySelector("[data-more]").onclick = () => modal("More", `<div class="menu">
      <button class="btn" data-m="reports">Reports</button>
      <button class="btn js-xls2">Excel export</button>
      <button class="btn" data-m="setup">Setup</button>
      ${S.isOwner ? `<button class="btn" data-m="activity">Activity log</button>${demoLocal ? "" : `<button class="btn js-demo2">${demo ? "■ Exit demo" : "▶ Demo mode"}</button>`}` : ""}
      <button class="btn danger js-out2">Sign out</button></div>`, "", (close) => {
    document.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { close(); go(b.dataset.m); }));
    document.querySelector(".js-xls2").onclick = () => { close(); exportXls(); };
    document.querySelector(".js-out2").onclick = signOut;
    if (document.querySelector(".js-demo2")) document.querySelector(".js-demo2").onclick = toggleDemo;
  });
  document.querySelectorAll(".tab[data-tab]").forEach((t) => (t.onclick = () => go(t.dataset.tab)));

  sb.auth.getSession().then(({ data }) => (data.session ? enter() : showLogin()));
})();
