// Team dashboard.
(function () {
  const { cfg, sb, toMin: rawMin, fromMin, clock, slotLabel, normPhone, waNumber, waLink, driverText, waPreview, driverSheet, routeMap, mapPage, downloadPdfs, copyText, sheetPanel, allCarsPanel, showPages, crewForm, readCrew, carFront, km, esc, mapsUrl, navUrl, parseMapsLink, isShortMapsLink, pinPicker } = window.Santa;
  const $ = (id) => document.getElementById(id);

  // Plain-language names for each status.
  const STATUS = { new: "To call", confirmed: "Confirmed", done: "Visited", cancelled: "Cancelled", waitlist: "Waitlist" };
  const ACTIVE = ["new", "confirmed", "done"];
  const PAY = { cash: "Cash", cliq: "CliQ", transfer: "Bank transfer" };

  const S = {
    me: "", tab: "bookings", settings: null, cars: [], areas: [], expenses: [], overrides: [], bookings: [], messages: [],
    search: "", filter: "all",
    log: null, logMore: false, logF: { q: "", kind: "all", who: "" },
    schedView: null, schedCar: null,   // null = pick by screen width
    moving: null,            // booking id being moved by tapping
    routeCar: null, donCar: null, printCar: null,
    map: null, pendingRender: false,
  };

  // ---------- Small helpers ----------
  // Minutes into the evening; times before 06:00 count as after midnight (12:30 AM -> 24:30).
  const toMin = (t) => { const m = rawMin(t); return m < 360 ? m + 1440 : m; };
  const hhmm = (v) => (v ? String(v).slice(0, 5) : "");
  const label = (slot) => slotLabel(slot, S.settings.slot_minutes);
  const shortTime = (slot) => clock(slot);
  const carById = (id) => S.cars.find((c) => c.id === id);
  const carName = (id) => carById(id)?.name || "No car";
  // Areas are always A to Z, same as the booking form ("1st Circle" … "8th Circle" in number order, "Other" last).
  const sortAreas = () => S.areas.sort((a, b) => a.name_en === "Other" ? 1 : b.name_en === "Other" ? -1 : a.name_en.localeCompare(b.name_en, "en", { numeric: true }));
  const areaById = (id) => S.areas.find((a) => a.id === id);
  const areaName = (id) => areaById(id)?.name_en || "-";
  // An area's own cars: its car, plus an optional second car that shares it.
  const servesArea = (a, carId) => !!carId && (a.car_id === carId || a.car2_id === carId);
  const areaCars = (id) => { const a = areaById(id); return a ? [a.car_id, a.car2_id].filter((c, i, l) => c && l.indexOf(c) === i) : []; };
  const bookingById = (id) => S.bookings.find((b) => b.id === id);
  const activeCars = () => S.cars.filter((c) => c.active).sort((a, b) => a.sort - b.sort || a.id - b.id);
  // All timestamps are shown in Jordan time, whatever the viewer's device is set to.
  const TZ = "Asia/Amman";
  // "3:05 PM" (or "3:05:09 PM") in Jordan time.
  const timeJo = (iso, sec) => new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", ...(sec ? { second: "2-digit" } : {}), hour12: true });
  const dateTime = (iso) => `${new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short" })}, ${timeJo(iso)}`;
  const todayJo = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });   // 2026-12-24
  const jd = (n) => `${Number(n || 0).toLocaleString("en-GB", { maximumFractionDigits: 2 })} JD`;
  // What a family actually paid, the same way as December: "" (not recorded yet), "none" (didn't pay)
  // or how they paid. Stored as amount + donation_method; Didn't pay is an amount of 0.
  const HOW = { ...PAY, none: "Didn't pay" };
  // A cancelled booking never shows a payment: it just says Cancelled.
  const howOf = (b) => (b.status === "cancelled" || b.amount == null ? "" : Number(b.amount) === 0 ? "none" : b.donation_method || b.payment_method);
  const paidText = (b) => { const h = howOf(b); return h === "none" ? "Didn't pay" : h ? `${jd(b.amount)} · ${HOW[h]}` : ""; };
  const payPatch = (how, amount) => (how === "none" ? { amount: 0, donation_method: null, paid: false }
    : how ? { amount, donation_method: how, paid: Number(amount) > 0 } : { amount: null, donation_method: null, paid: false });

  // A car's own hours (or the night's).
  const carStart = (c) => toMin(hhmm(c.start_time || S.settings.start_time));
  const carEnd = (c) => toMin(hhmm(c.end_time || S.settings.end_time));
  const carWorks = (c, slot) => toMin(slot) >= carStart(c) && toMin(slot) + S.settings.slot_minutes <= carEnd(c);
  const hasOwnHours = (c) => !!(c.start_time || c.end_time);
  // Every time slot of the night, widened by any car with longer hours.
  function slots() {
    const s = S.settings, cars = activeCars(), out = [];
    const a = Math.min(toMin(s.start_time), ...cars.map(carStart));
    const z = Math.max(toMin(s.end_time), ...cars.map(carEnd));
    for (let m = a; m + s.slot_minutes <= z; m += s.slot_minutes) out.push(fromMin(m));
    return out;
  }
  const override = (carId, slot) => S.overrides.find((o) => o.car_id === carId && hhmm(o.slot_time) === slot);
  function capacity(carId, slot) {
    const o = override(carId, slot), car = carById(carId);
    if (!car || !car.active || o?.blocked || !carWorks(car, slot)) return 0;
    return o?.capacity ?? S.settings.default_capacity;
  }
  const inCell = (carId, slot) =>
    S.bookings.filter((b) => b.car_id === carId && hhmm(b.slot_time) === slot && ACTIVE.includes(b.status));
  const freeIn = (carId, slot, ignoreId) => capacity(carId, slot) - inCell(carId, slot).filter((b) => b.id !== ignoreId).length;

  function point(b) {
    if (b.lat != null) return [b.lat, b.lng];
    const a = areaById(b.area_id);
    return a && a.lat != null ? [a.lat, a.lng] : [null, null];
  }
  function carCentre(carId) {
    const pts = S.areas.filter((a) => servesArea(a, carId) && a.lat != null);
    if (!pts.length) return [null, null];
    return [pts.reduce((s, a) => s + a.lat, 0) / pts.length, pts.reduce((s, a) => s + a.lng, 0) / pts.length];
  }
  // Same rule as the database: distance to the car's neighbouring stops, else to its zone.
  function carDistance(carId, slot, lat, lng, ignoreId) {
    const step = S.settings.slot_minutes;
    const near = [fromMin(toMin(slot) - step), fromMin(toMin(slot) + step)];
    const ds = S.bookings
      .filter((b) => b.id !== ignoreId && b.car_id === carId && ACTIVE.includes(b.status) && near.includes(hhmm(b.slot_time)))
      .map((b) => km(lat, lng, ...point(b))).filter((d) => d != null);
    return ds.length ? Math.min(...ds) : km(lat, lng, ...carCentre(carId));
  }
  // The website's rule: the area's own car if it's free. With two cars, the one with more room
  // at that time, then the one with fewer visits that night. Anything else is for the team to assign.
  function pickCar(slot, areaId, ignoreId) {
    const night = (id) => S.bookings.filter((b) => b.id !== ignoreId && b.car_id === id && ACTIVE.includes(b.status)).length;
    const car = areaCars(areaId).map(carById).filter((c) => c?.active && freeIn(c.id, slot, ignoreId) > 0)
      .sort((x, y) => freeIn(y.id, slot, ignoreId) - freeIn(x.id, slot, ignoreId) || night(x.id) - night(y.id) || x.sort - y.sort || x.id - y.id)[0];
    return car ? { car, home: true } : null;
  }
  // For the team: the closest places to a wanted time, any car, home car first.
  function options(b, wanted, limit = 4) {
    const [lat, lng] = point(b);
    const home = areaCars(b.area_id);
    const pref = toMin(wanted || hhmm(b.preferred_time) || slots()[0]);
    const out = [];
    for (const slot of slots().slice().sort((x, y) => Math.abs(toMin(x) - pref) - Math.abs(toMin(y) - pref))) {
      const best = activeCars().filter((c) => freeIn(c.id, slot, b.id) > 0)
        .map((c) => ({ car: c, slot, home: home.includes(c.id), d: lat == null ? null : carDistance(c.id, slot, lat, lng, b.id) }))
        .sort((x, y) => (y.home - x.home) || ((x.d ?? 99) - (y.d ?? 99)))[0];
      if (best) out.push(best);
      if (out.length >= limit) break;
    }
    return out;
  }
  const optionText = (o) => `${o.car.name} at ${shortTime(o.slot)}${o.home ? " · their area's car" : o.d != null ? ` · ${o.d.toFixed(1)} km away` : ""}`;

  function route(carId) {
    return S.bookings.filter((b) => b.car_id === carId && ACTIVE.includes(b.status) && b.slot_time)
      .sort((a, b) => toMin(hhmm(a.slot_time)) - toMin(hhmm(b.slot_time)));
  }
  const hopLimit = () => Math.max(4, Number(S.settings.borrow_km) * 1.5);
  function hopBefore(b) {
    const r = route(b.car_id), i = r.findIndex((x) => x.id === b.id);
    return i > 0 ? km(...point(r[i - 1]), ...point(b)) : null;
  }

  // What needs a check on each booking, as short tags (shown on the booking, with a "Needs a check" filter).
  function flagMap() {
    const m = new Map(), set = new Set(slots());
    const add = (b, t) => { const l = m.get(b.id) || []; if (!l.includes(t)) l.push(t); m.set(b.id, l); };
    for (const b of S.bookings) {
      if (!ACTIVE.includes(b.status)) continue;
      if (b.lat == null || b.lng == null) add(b, "No location");
      if (!b.car_id || !b.slot_time) add(b, "No time");
      else if (!set.has(hhmm(b.slot_time)) || (carById(b.car_id) && !carWorks(carById(b.car_id), hhmm(b.slot_time)))) add(b, "Outside hours");
      else if (!carById(b.car_id)?.active) add(b, "Car switched off");
      else if (override(b.car_id, hhmm(b.slot_time))?.blocked) add(b, "Blocked time");
    }
    for (const c of activeCars()) for (const t of slots()) if (inCell(c.id, t).length > capacity(c.id, t)) inCell(c.id, t).forEach((b) => add(b, "Double booked"));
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
      sb.from("settings").select("*").eq("id", 1).single(),
      sb.from("cars").select("*").order("sort").order("id"),
      sb.from("areas").select("*").order("sort").order("name_en"),
      sb.from("slot_overrides").select("*"),
      sb.from("bookings").select("*").order("created_at"),
      sb.from("messages").select("*").order("created_at", { ascending: false }),
    ]);
    const bad = r.find((x) => x.error);
    if (bad) { console.error(bad.error); toast("Couldn't load data: " + bad.error.message); return false; }
    [S.settings, S.cars, S.areas, S.overrides, S.bookings, S.messages] = r.map((x) => x.data);
    // Expenses (one total per car). null = the table isn't in the database yet.
    const ex = await sb.from("eve_expenses").select("*");
    S.expenses = ex.error ? null : ex.data || [];
    // Each car's details and crew, for the printed package. null = the table isn't in the database yet.
    const cr = await sb.from("eve_car_crew").select("*");
    S.crew = cr.error ? null : cr.data || [];
    // Who was sent the Christmas letter. null = the table isn't in the database yet.
    await loadLetters();
    sortAreas();
    return true;
  }
  async function reloadBookings() {
    const { data, error } = await sb.from("bookings").select("*").order("created_at");
    if (error) { console.error(error); return toast("Couldn't refresh bookings. Check your connection."); }
    S.bookings = data;
    softRender();
  }
  // Re-read bookings right before placing a family, so the capacity checks
  // see a booking made on the website a moment ago. False if offline.
  async function freshBookings() {
    const { data, error } = await sb.from("bookings").select("*").order("created_at");
    if (error) { toast("Couldn't check the latest bookings. Check your connection."); return false; }
    S.bookings = data;
    return true;
  }
  // Don't redraw under someone who is typing.
  function softRender() {
    const a = document.activeElement;
    if (a && $("main").contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) { S.pendingRender = true; return; }
    render();
  }
  $("main").addEventListener("focusout", () => setTimeout(() => {
    if (S.pendingRender && !(document.activeElement && $("main").contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) {
      S.pendingRender = false; render();
    }
  }, 50));

  async function update(b, patch, quiet) {
    patch = { ...patch, updated_by: S.me };
    const { error } = await sb.from("bookings").update(patch).eq("id", b.id);
    if (error) { toast("Not saved: " + error.message); return false; }
    Object.assign(b, patch);
    if (!quiet) toast("Saved");
    render();
    return true;
  }

  // Move a family to a car + time, with undo.
  async function moveTo(b, carId, slot) {
    if (!(await freshBookings())) return;
    b = S.bookings.find((x) => x.id === b.id) || b;
    if (!okToPlace(b, carId, slot)) { render(); return; }
    const before = { car_id: b.car_id, slot_time: b.slot_time, status: b.status };
    const patch = { car_id: carId, slot_time: slot };
    if (b.status === "waitlist" || b.status === "cancelled") patch.status = "new";
    S.moving = null;
    if (await update(b, patch, true)) toast(`${b.name} moved to ${carName(carId)} at ${shortTime(slot)}`, () => update(b, before, true));
  }
  // Asks before putting a family where the car can't normally go. Returns false if the team says no.
  function okToPlace(b, carId, slot) {
    const car = carById(carId), o = override(carId, slot);
    if (!car?.active) return confirm(`${carName(carId)} is switched off. Put ${b.name} there anyway?`);
    if (!carWorks(car, slot)) return confirm(`${car.name} isn't working at ${shortTime(slot)}. Put ${b.name} there anyway?`);
    if (o?.blocked) return confirm(`${car.name} is blocked at ${shortTime(slot)}. Put ${b.name} there anyway?`);
    if (freeIn(carId, slot, b.id) <= 0) return confirm(`${car.name} already has a visit at ${shortTime(slot)}. Put ${b.name} there too?`);
    return true;
  }
  async function swap(a, b) {
    const pa = { car_id: a.car_id, slot_time: a.slot_time }, pb = { car_id: b.car_id, slot_time: b.slot_time };
    S.moving = null;
    if (!(await update(a, pb, true))) return;
    // If the second half fails, put the first family back so nobody is double-booked.
    if (!(await update(b, pa, true))) { await update(a, pa, true); return; }
    toast(`Swapped ${a.name} and ${b.name}`, async () => (await update(a, pa, true)) && update(b, pb, true));
  }
  async function setStatus(b, status) {
    const before = { status: b.status, car_id: b.car_id, slot_time: b.slot_time };
    const patch = { status };
    if (status === "waitlist") { patch.car_id = null; patch.slot_time = null; }
    if (ACTIVE.includes(status) && (!b.car_id || !b.slot_time)) return toast(`Give ${b.name} a car and a time first (Find a place or Move).`);
    // A booking becomes Visited only on the Donations page, when its payment is recorded.
    if (status === "done") return toast("Record the payment on the Donations page: that marks it Visited.");
    if (await update(b, patch, true)) toast(`${b.name}: ${STATUS[status]}`, () => update(b, before, true));
  }
  async function setCarHours(car, patch) {
    const before = { start_time: car.start_time ?? null, end_time: car.end_time ?? null };
    const { error } = await sb.from("cars").update(patch).eq("id", car.id);
    if (error) return toast("Not saved: " + error.message);
    Object.assign(car, patch);
    render();
    toast(`${car.name} now works ${shortTime(fromMin(carStart(car)))} to ${shortTime(fromMin(carEnd(car)))}`, async () => {
      const { error } = await sb.from("cars").update(before).eq("id", car.id);
      if (error) { toast("Not saved: " + error.message); return false; }
      Object.assign(car, before); render();
    });
  }
  async function setOverride(carId, slot, patch) {
    const cur = override(carId, slot) || { car_id: carId, slot_time: slot, capacity: null, blocked: false };
    const row = { car_id: carId, slot_time: slot, capacity: cur.capacity, blocked: cur.blocked, ...patch };
    const { error } = await sb.from("slot_overrides").upsert(row);
    if (error) return toast("Not saved: " + error.message);
    S.overrides = S.overrides.filter((o) => !(o.car_id === carId && hhmm(o.slot_time) === slot)).concat([row]);
    render();
  }

  // ---------- Render ----------
  function render() {
    if (!S.settings) return;
    document.body.classList.toggle("moving", !!S.moving);
    document.body.classList.remove("fit-grid");
    document.querySelectorAll(".tab[data-tab]").forEach((t) => t.setAttribute("aria-selected", t.dataset.tab === S.tab));
    const wait = S.bookings.filter((b) => b.status === "waitlist").length;
    document.querySelectorAll(".c-wait").forEach((el) => { el.textContent = wait; el.hidden = !wait; });
    const toCall = S.bookings.filter((b) => b.status === "new").length;
    document.querySelectorAll(".c-call").forEach((el) => { el.textContent = toCall; el.hidden = !toCall; });
    const unread = S.messages.filter((m) => !m.handled).length;
    document.querySelectorAll(".c-msg").forEach((el) => { el.textContent = unread; el.hidden = !unread; });
    document.querySelectorAll(".bar-date").forEach((el) => (el.textContent = "Christmas Eve · " + new Date(S.settings.event_date + "T12:00:00")
      .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })));
    renderGate();
    const more = document.querySelector("[data-more]");
    if (more) more.setAttribute("aria-selected", ["routes", "print", "reports", "letters", "messages", "setup"].includes(S.tab));
    if (S.tab === "activity" && !S.isOwner) S.tab = "bookings";
    if (S.map && S.tab !== "routes") { S.map.remove(); S.map = null; }
    const focusId = document.activeElement?.id;
    const scroll = document.querySelector(".grid-wrap")?.scrollTop;
    ({ bookings: viewBookings, schedule: viewSchedule, waitlist: viewWaitlist, routes: viewRoutes,
       donations: viewDonations, print: viewPrint, reports: viewReports, letters: viewLetters, messages: viewMessages, setup: viewSetup, activity: viewActivity })[S.tab]();
    // Phones: a swipeable row of buttons scrolls to show the one that's pressed.
    document.querySelectorAll(".chips").forEach((c) => { const on = c.querySelector('[aria-pressed="true"]'); if (on && c.scrollWidth > c.clientWidth) c.scrollLeft = on.offsetLeft - c.offsetLeft - (c.clientWidth - on.offsetWidth) / 2; });
    if (scroll != null && document.querySelector(".grid-wrap")) document.querySelector(".grid-wrap").scrollTop = scroll;
    if (focusId?.startsWith("keep-") && $(focusId)) { const el = $(focusId); el.focus(); el.setSelectionRange?.(el.value.length, el.value.length); }
  }
  const intro = (title, text) => `<div class="intro"><h2>${title}</h2><p>${text}</p></div>`;
  const carChips = (sel, attr) => `<div class="chips">${activeCars().map((c) =>
    `<button class="chip" ${attr}="${c.id}" aria-pressed="${c.id === sel}">${esc(c.name)}<span class="n">${route(c.id).length}</span></button>`).join("")}</div>`;
  const ensureCar = (key) => { if (!carById(S[key]) || !carById(S[key]).active) S[key] = activeCars()[0]?.id ?? null; return S[key]; };

  // ===== Bookings (home) =====
  function viewBookings() {
    const active = S.bookings.filter((b) => ACTIVE.includes(b.status));
    let cap = 0;
    for (const c of activeCars()) for (const s of slots()) cap += capacity(c.id, s);
    const pct = cap ? Math.round((active.length / cap) * 100) : 0;
    const count = (st) => S.bookings.filter((b) => b.status === st).length;
    const raised = S.bookings.reduce((s, b) => s + (Number(b.amount) || 0), 0);
    const flags = (S.flags = flagMap());

    const FILTERS = [["all", "All"], ["new", "To call"], ["confirmed", "Confirmed"], ["check", "Needs a check"], ["waitlist", "Waitlist"], ["done", "Visited"], ["cancelled", "Cancelled"]];
    const inFilter = (b, k = S.filter) => (k === "all" ? b.status !== "cancelled" : k === "check" ? flags.has(b.id) : b.status === k);
    const q = S.search.trim().toLowerCase();
    const list = S.bookings
      .filter((b) => inFilter(b))
      .filter((b) => !q || [b.ref, b.name, b.phone, b.email, areaName(b.area_id), carName(b.car_id)].join(" ").toLowerCase().includes(q))
      .sort((a, b) => (a.slot_time ? toMin(hhmm(a.slot_time)) : 9999) - (b.slot_time ? toMin(hhmm(b.slot_time)) : 9999) || (a.car_id || 99) - (b.car_id || 99));

    $("main").innerHTML = `
      <div class="tiles">
        <button class="tile" data-go="schedule"><b>${active.length} <span class="muted" style="font-size:16px">of ${cap}</span></b><span>Visits booked</span><div class="bar-meter"><i style="width:${Math.min(100, pct)}%"></i></div></button>
        <button class="tile call" data-filter="new"><b>${count("new")}</b><span>Families to call and confirm</span></button>
        <button class="tile wait" data-go="waitlist"><b>${count("waitlist")}</b><span>Waiting for a place</span></button>
        <button class="tile money" data-go="donations"><b>${jd(raised)}</b><span>Donations recorded</span></button>
      </div>
      <input class="search" id="keep-search" type="search" placeholder="Find a family: name, phone, booking number or area" value="${esc(S.search)}" autocomplete="off">
      <div class="chips">${FILTERS.map(([k, t]) => `<button class="chip" data-filter="${k}" aria-pressed="${S.filter === k}">${t}<span class="n">${S.bookings.filter((b) => inFilter(b, k)).length}</span></button>`).join("")}</div>
      <div class="list">${list.map(itemHtml).join("") || `<div class="empty">${q ? "No family matches your search." : "Nothing here yet."}</div>`}</div>`;

    $("keep-search").oninput = (e) => { S.search = e.target.value; render(); };
    wireCommon();
  }
  function itemHtml(b) {
    const when = b.slot_time
      ? `<b>${esc(shortTime(hhmm(b.slot_time)))}</b><span>${esc(carName(b.car_id))}</span>`
      : `<b class="muted">No time</b><span>wants ${esc(shortTime(hhmm(b.preferred_time)))}</span>`;
    const act = b.status === "new"
      ? `<button class="btn small do-confirm" data-confirm="${b.id}" title="Press after you've called them and they've confirmed">Mark confirmed</button>`
      : b.status === "waitlist" ? `<button class="btn small" data-go="waitlist">Find a place</button>` : "";
    return `<div class="item" data-open="${b.id}" role="button" tabindex="0">
      <div class="when">${when}</div>
      <div class="who"><b>${esc(b.name)}</b>${flagTags(S.flags?.get(b.id))}<div>${esc(areaName(b.area_id))} · <span class="num">${esc(b.phone)}</span> · ${esc(b.ref)}</div></div>
      <div class="act"><span class="pill ${b.status}">${STATUS[b.status]}</span>${howOf(b) ? `<span class="pill${howOf(b) === "none" ? "" : " money"}">${esc(howOf(b) === "none" ? "Didn't pay" : jd(b.amount))}</span>` : ""}${act}</div>
    </div>`;
  }
  function wireCommon() {
    const m = $("main");
    m.querySelectorAll("[data-open]").forEach((el) => {
      el.onclick = (e) => { if (e.target.closest("[data-confirm],[data-go]")) return; openBooking(el.dataset.open); };
      el.onkeydown = (e) => { if (e.key === "Enter") openBooking(el.dataset.open); };
    });
    m.querySelectorAll("[data-confirm]").forEach((el) => (el.onclick = (e) => { e.stopPropagation(); setStatus(bookingById(el.dataset.confirm), "confirmed"); }));
    m.querySelectorAll("[data-filter]").forEach((el) => (el.onclick = () => { S.filter = el.dataset.filter; S.tab = "bookings"; render(); }));
    m.querySelectorAll("[data-go]").forEach((el) => (el.onclick = (e) => { e.stopPropagation(); S.tab = el.dataset.go; render(); scrollTo(0, 0); }));
  }

  // ===== Schedule =====
  function viewSchedule() {
    if (!S.schedView) S.schedView = innerWidth < 820 ? "car" : "grid";
    const cars = activeCars(), sl = slots();
    const moving = S.moving && bookingById(S.moving);
    let html = intro("Schedule", "Each car's visits through the night. Drag a family to another spot, or drop them on another family to swap. On a phone: tap a family, then tap where they should go.");
    html += `<div class="row">
      <div class="chips"><button class="chip" data-view="grid" aria-pressed="${S.schedView === "grid"}">All cars</button><button class="chip" data-view="car" aria-pressed="${S.schedView === "car"}">One car</button></div>
      <div class="legend"><span><i style="background:var(--call-soft);border-left:3px solid var(--call)"></i>To call</span><span><i style="background:var(--ok-soft);border-left:3px solid var(--ok)"></i>Confirmed</span><span><i style="background:var(--done-soft);border-left:3px solid var(--done)"></i>Visited</span><span><i style="border:1px dashed #bbb"></i>Free</span><span><i style="background:#ebe6e2"></i>Blocked</span><span><i class="dot asked"></i>Asked for another time</span></div></div>`;
    if (moving) html += `<div class="moving-bar"><b>Moving ${esc(moving.name)}</b><span>Tap a green spot, or another family to swap.</span><button class="btn small" id="cancel-move">Cancel</button></div>`;

    // Placed at a different time from the one the family asked for.
    const askedOther = (b) => b.slot_time && b.preferred_time && hhmm(b.preferred_time) !== hhmm(b.slot_time);
    const fam = (b) => {
      const hop = hopBefore(b), moved = askedOther(b);
      return `<button class="fam ${b.status}${moved ? " moved" : ""}${S.moving === b.id ? " selected" : ""}" draggable="true" data-fam="${b.id}" title="${esc([`${b.name} · ${STATUS[b.status]}`, moved && `Asked for ${shortTime(hhmm(b.preferred_time))}, now ${shortTime(hhmm(b.slot_time))}`, b.notes && "Notes: " + b.notes, b.admin_notes && "Team notes: " + b.admin_notes].filter(Boolean).join("\n"))}">
        <b>${esc(S.schedView === "grid" ? b.name.replace(/\s+family$/i, "") : b.name)}</b><span>${moved ? `<em class="asked">Asked ${esc(shortTime(hhmm(b.preferred_time)))} · </em>` : ""}${hop != null && hop > hopLimit() ? `<em class="far">${hop.toFixed(1)} km from last stop · </em>` : ""}${esc(areaName(b.area_id))}</span>${S.schedView === "grid" ? "" : oneCols(b, hop)}</button>`;
    };
    // One car on a wide screen: the planning details, one column each (labels in ONE_COLS).
    const oneCols = (b, hop) => {
      const moved = b.slot_time && hhmm(b.preferred_time) !== hhmm(b.slot_time);
      return `<i class="x st-${b.status}">${STATUS[b.status]}</i><i class="x num">${esc(b.phone)}</i>`
        + `<i class="x${moved ? " warn" : ""}">${moved ? `Wanted ${esc(shortTime(hhmm(b.preferred_time)))}` : "Same"}</i>`
        + `<i class="x${hop != null && hop > hopLimit() ? " warn" : ""}">${hop == null ? "First stop" : `${hop.toFixed(1)} km`}</i>`
        + `<i class="x${b.lat == null ? " warn" : ""}">${b.lat == null ? "No pin, area only" : "Pin set"}</i>`;
    };
    const cell = (c, s) => {
      const o = override(c.id, s), list = inCell(c.id, s), cap = capacity(c.id, s);
      const canDrop = moving && !o?.blocked && freeIn(c.id, s, moving.id) > 0 && !list.some((b) => b.id === moving.id);
      const cls = [o?.blocked ? "blocked" : "", list.length > cap ? "over" : "", canDrop ? "can-drop" : ""].join(" ");
      if (!carWorks(c, s) && !list.length) return { cls: "off", inner: `<div class="cellbox"><button class="slotbtn" data-cell="${c.id}|${s}" title="Outside ${esc(c.name)}'s hours">Not working</button></div>` };
      const spot = o?.blocked ? `<button class="slotbtn" data-cell="${c.id}|${s}">Blocked</button>`
        : list.length < cap ? `<button class="slotbtn" data-cell="${c.id}|${s}" aria-label="Free: ${esc(c.name)} at ${esc(shortTime(s))}">+</button>` : "";
      return { cls, inner: `<div class="cellbox">${list.map(fam).join("")}${spot}</div>` };
    };

    // Both views use the same table (One car is just a single column), sized by fitGrid() to fill the screen.
    const grid = (cars) => `<div class="grid-wrap"><table class="grid${cars.length === 1 ? " one" : ""}"><thead><tr><th class="time">Time</th>${cars.map((c) =>
        `<th><div class="one-head"><div>${esc(c.name)}<small>${esc(c.driver || "No driver yet")} · ${route(c.id).length} visit${route(c.id).length === 1 ? "" : "s"}${hasOwnHours(c) ? ` · ${esc(shortTime(fromMin(carStart(c))))} to ${esc(shortTime(fromMin(carEnd(c))))}` : ""}</small></div>${cars.length === 1 ? `<span>Status</span><span>Phone</span><span>Time they asked for</span><span>From last stop</span><span>Map pin</span>` : ""}</div></th>`).join("")}</tr></thead><tbody>
        ${sl.map((s) => `<tr><th class="time num">${esc(shortTime(s))}</th>${cars.map((c) => {
          const x = cell(c, s); return `<td class="${x.cls}" data-car="${c.id}" data-slot="${s}">${x.inner}</td>`;
        }).join("")}</tr>`).join("")}</tbody></table></div>`;
    if (S.schedView === "grid") html += grid(cars);
    else {
      const carId = ensureCar("schedCar");
      const c = carById(carId);
      html += carChips(carId, "data-schedcar");
      html += c ? grid([c]) : `<div class="empty">No cars are running. Switch one on in Setup.</div>`;
    }
    $("main").innerHTML = html;
    wireSchedule();
    fitGrid();
  }
  // Schedule (All cars or One car): size the rows so the whole night fits on screen with no scrolling.
  // A cell holding two families gets two row-units. Below a set height the area line is hidden.
  function fitGrid() {
    const wrap = $("main").querySelector(".grid-wrap"), table = wrap?.querySelector("table");
    if (!table) return;
    const rows = [...table.tBodies[0].rows];
    const units = rows.map((r) => Math.max(1, ...[...r.cells].map((c) => c.querySelectorAll(".fam").length + (c.querySelector(".fam") && c.querySelector(".slotbtn") ? 1 : 0))));
    const total = units.reduce((a, b) => a + b, 0) || 1;
    wrap.style.maxHeight = "none";
    document.body.classList.add("fit-grid");   // page uses the full width and drops its bottom padding
    const size = (room) => {
      const unit = Math.max(16, Math.floor(room / total));
      table.style.setProperty("--unit", unit + "px");
      table.classList.toggle("tiny", unit < 24);   // too short for the area line: name only
      rows.forEach((r, i) => (r.style.height = unit * units[i] + "px"));
    };
    // Fill the screen: start small, then grow (or shrink) the rows by exactly the space left over.
    size(16 * total);
    const padBottom = parseFloat(getComputedStyle(wrap.parentElement).paddingBottom) || 0;
    size(table.tBodies[0].offsetHeight + innerHeight - wrap.getBoundingClientRect().bottom - padBottom - 2);
    const spill = document.documentElement.scrollHeight - innerHeight;
    if (spill > 0) size(table.tBodies[0].offsetHeight - spill - 2);
    const inner = wrap.scrollHeight - wrap.clientHeight;   // rounding inside the table
    if (inner > 0) size(table.tBodies[0].offsetHeight - inner - 1);
  }
  addEventListener("resize", () => { if (S.tab === "schedule") fitGrid(); });
  function wireSchedule() {
    const m = $("main");
    m.querySelectorAll("[data-view]").forEach((el) => (el.onclick = () => { S.schedView = el.dataset.view; render(); }));
    m.querySelectorAll("[data-schedcar]").forEach((el) => (el.onclick = () => { S.schedCar = Number(el.dataset.schedcar); render(); }));
    if ($("cancel-move")) $("cancel-move").onclick = () => { S.moving = null; render(); };
    m.querySelectorAll(".fam").forEach((el) => {
      el.onclick = () => {
        const b = bookingById(el.dataset.fam);
        if (S.moving && S.moving !== b.id) return swap(bookingById(S.moving), b);
        if (S.moving === b.id) { S.moving = null; return render(); }
        famMenu(b);
      };
      el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", el.dataset.fam); e.dataTransfer.effectAllowed = "move"; });
      el.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add("selected"); });
      el.addEventListener("dragleave", () => el.classList.remove("selected"));
      el.addEventListener("drop", (e) => {
        e.preventDefault(); e.stopPropagation(); el.classList.remove("selected");
        const a = bookingById(e.dataTransfer.getData("text/plain")), b = bookingById(el.dataset.fam);
        if (a && b && a.id !== b.id) swap(a, b);
      });
    });
    m.querySelectorAll("td[data-car]").forEach((td) => {
      td.addEventListener("dragover", (e) => { e.preventDefault(); td.classList.add("drag-over"); });
      td.addEventListener("dragleave", () => td.classList.remove("drag-over"));
      td.addEventListener("drop", (e) => {
        e.preventDefault(); td.classList.remove("drag-over");
        const b = bookingById(e.dataTransfer.getData("text/plain"));
        const carId = Number(td.dataset.car), slot = td.dataset.slot;
        if (b && !(b.car_id === carId && hhmm(b.slot_time) === slot)) moveTo(b, carId, slot);
      });
    });
    m.querySelectorAll("[data-cell]").forEach((el) => (el.onclick = () => {
      const [car, slot] = el.dataset.cell.split("|");
      if (S.moving) return moveTo(bookingById(S.moving), Number(car), slot);
      cellMenu(Number(car), slot);
    }));
  }
  function famMenu(b) {
    modal(`${esc(b.name)}`, `<div class="menu">
      <p class="muted" style="margin:0">${esc(carName(b.car_id))} · ${esc(label(hhmm(b.slot_time)))} · ${esc(areaName(b.area_id))} · <span class="pill ${b.status}">${STATUS[b.status]}</span></p>
      <button class="btn" id="m-move">Move or swap this family</button>
      <button class="btn" id="m-open">Open details</button>
      ${b.status === "new" ? `<button class="btn good" id="m-conf">Mark as confirmed</button>` : ""}
      ${["new", "confirmed"].includes(b.status) && b.car_id && b.slot_time ? `<button class="btn good" id="m-pay">Record payment (marks it Visited)</button>` : ""}
      ${b.car_id && b.slot_time ? `<button class="btn" id="m-spot">Block ${esc(carName(b.car_id))} at ${esc(shortTime(hhmm(b.slot_time)))}, or allow more than one family</button>` : ""}
    </div>`, "", (close) => {
      if ($("m-spot")) $("m-spot").onclick = () => { close(); cellMenu(b.car_id, hhmm(b.slot_time)); };
      $("m-move").onclick = () => { close(); S.moving = b.id; S.tab = "schedule"; render(); };
      $("m-open").onclick = () => { close(); openBooking(b.id); };
      if ($("m-conf")) $("m-conf").onclick = () => { close(); setStatus(b, "confirmed"); };
      if ($("m-pay")) $("m-pay").onclick = () => { close(); payFor(b); };
    });
  }
  function cellMenu(carId, slot) {
    const o = override(carId, slot), car = carById(carId);
    const cap = o?.capacity ?? S.settings.default_capacity;
    if (!carWorks(car, slot)) {
      const later = toMin(slot) >= carEnd(car);
      return modal(`${esc(car.name)} · ${esc(label(slot))}`, `<div class="menu">
        <p class="muted" style="margin:0">${esc(car.name)} works ${esc(shortTime(fromMin(carStart(car))))} to ${esc(shortTime(fromMin(carEnd(car))))}, so it has no visits at this time.</p>
        <button class="btn primary" id="c-ext">${later ? `Keep ${esc(car.name)} working until ${esc(shortTime(fromMin(toMin(slot) + S.settings.slot_minutes)))}` : `Start ${esc(car.name)} at ${esc(shortTime(slot))}`}</button>
      </div>`, "", (close) => {
        $("c-ext").onclick = () => { close(); setCarHours(car, later ? { end_time: fromMin(toMin(slot) + S.settings.slot_minutes) } : { start_time: slot }); };
      });
    }
    modal(`${esc(carName(carId))} · ${esc(label(slot))}`, `<div class="menu">
      ${o?.blocked ? "" : `<button class="btn primary" id="c-add">Add a booking here</button>`}
      <button class="btn" id="c-block">${o?.blocked ? "Unblock this time" : "Block this time (no visits)"}</button>
      <label class="f"><span>How many visits can this car do at this time?</span>
        <div class="row"><input type="number" min="0" id="c-cap" value="${cap}" style="width:100px"><button class="btn" id="c-cap-save">Save</button></div></label>
    </div>`, "", (close) => {
      if ($("c-add")) $("c-add").onclick = () => { close(); quickAdd({ car: carId, slot }); };
      $("c-block").onclick = () => { close(); setOverride(carId, slot, { blocked: !o?.blocked }); };
      $("c-cap-save").onclick = () => {
        const v = Number($("c-cap").value);
        if (isNaN(v) || v < 0) return;
        close(); setOverride(carId, slot, { capacity: v === S.settings.default_capacity ? null : v });
      };
    });
  }

  // ===== Waitlist =====
  // How far a car would be from this family at a time, and from what (its stop before/after, or its area).
  function distanceInfo(carId, slot, b) {
    const [lat, lng] = point(b);
    if (lat == null) return null;
    const step = S.settings.slot_minutes;
    const near = S.bookings
      .filter((x) => x.id !== b.id && x.car_id === carId && ACTIVE.includes(x.status) &&
        [fromMin(toMin(slot) - step), fromMin(toMin(slot) + step)].includes(hhmm(x.slot_time)))
      .map((x) => ({ d: km(lat, lng, ...point(x)), from: `its ${toMin(hhmm(x.slot_time)) < toMin(slot) ? "stop before" : "stop after"} (${areaName(x.area_id)})` }))
      .filter((x) => x.d != null).sort((x, y) => x.d - y.d)[0];
    if (near) return near;
    const d = km(lat, lng, ...carCentre(carId));
    return d == null ? null : { d, from: "its usual areas" };
  }
  // Every free place within two hours of the wanted time, scored: closer in time and distance is better.
  function waitOptions(b) {
    const want = toMin(hhmm(b.preferred_time));
    const home = areaCars(b.area_id);
    const out = [];
    for (const slot of slots()) {
      const diff = toMin(slot) - want;
      if (Math.abs(diff) > 120) continue;
      for (const c of activeCars()) {
        if (freeIn(c.id, slot, b.id) <= 0) continue;
        const info = distanceInfo(c.id, slot, b);
        const score = Math.abs(diff) / 30 + (info ? info.d / 2 : 1.5) + (home.includes(c.id) ? 0 : 0.5);
        out.push({ car: c, slot, diff, home: home.includes(c.id), info, score });
      }
    }
    return out.sort((x, y) => x.score - y.score).slice(0, 5);
  }
  const diffText = (m) => m === 0 ? "Exact time" : `${Math.abs(m) >= 60 ? `${Math.floor(Math.abs(m) / 60)} h ` : ""}${Math.abs(m) % 60 ? `${Math.abs(m) % 60} min ` : ""}${m < 0 ? "earlier" : "later"}`.replace("  ", " ");
  const distClass = (d) => d == null ? "" : d <= 2 ? "near" : d <= 5 ? "mid" : "far";
  function reason(o) {
    const bits = [];
    bits.push(o.diff === 0 ? "at the exact time they asked for" : `${diffText(o.diff).toLowerCase()} than they asked`);
    if (o.home) bits.unshift("their own area's car");
    if (o.info) bits.push(o.info.d < 0.1 ? `same area as ${o.info.from}` : `${o.info.d.toFixed(1)} km from ${o.info.from}`);
    return bits.join(", ");
  }

  function viewWaitlist() {
    const list = S.bookings.filter((b) => b.status === "waitlist");
    const groups = {};
    for (const b of list) (groups[hhmm(b.preferred_time)] ||= []).push(b);
    const times = Object.keys(groups).sort((x, y) => toMin(x) - toMin(y));

    $("main").innerHTML = intro("Waitlist", "Families who asked for a time that was already full, grouped by the time they wanted. For each family, compare the free places and press <b>Place</b> on the one you choose. Then call them to check it suits them.") +
      (list.length ? `<div class="legend"><span><i class="dot near"></i>Under 2 km: easy</span><span><i class="dot mid"></i>2 to 5 km: fine</span><span><i class="dot far"></i>Over 5 km: long drive</span></div>` +
        times.map((t) => `<section class="wgroup"><h3>Wanted ${esc(label(t))} <span class="muted">· ${groups[t].length} famil${groups[t].length === 1 ? "y" : "ies"}</span></h3>
          ${groups[t].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).map(waitCard).join("")}</section>`).join("")
        : `<div class="empty">Nobody is waiting. 🎉</div>`);
    wireCommon();
    $("main").querySelectorAll("[data-place]").forEach((el) => (el.onclick = () => {
      const [id, car, slot] = el.dataset.place.split("|");
      moveTo(bookingById(id), Number(car), slot);
    }));
    $("main").querySelectorAll("[data-remove]").forEach((el) => (el.onclick = () => setStatus(bookingById(el.dataset.remove), "cancelled")));
    // Phones: only the recommended time shows until "Show more" is tapped.
    $("main").querySelectorAll("[data-wmore]").forEach((el) => (el.onclick = () => {
      const open = el.closest(".wcard").classList.toggle("open"), n = Number(el.dataset.wmore);
      el.textContent = open ? "Show fewer" : `Show ${n} more time${n > 1 ? "s" : ""}`;
    }));
  }
  function waitCard(b) {
    const opts = waitOptions(b);
    const home = areaCars(b.area_id);
    return `<div class="wcard">
      <div class="wtop">
        <div><b>${esc(b.name)}</b><div class="muted">${esc(areaName(b.area_id))}${home.length ? ` · their area's car${home.length > 1 ? "s are" : " is"} ${esc(home.map(carName).join(" & "))}` : ""}${b.lat == null ? " · no map pin" : ""}</div></div>
        <div class="row"><a class="btn small" href="tel:${esc(b.phone)}">Call ${esc(b.phone)}</a>
          ${waNumber(b.phone) ? `<a class="btn small" target="_blank" rel="noopener" href="${waLink(b.phone)}">WhatsApp</a>` : ""}
          <button class="btn small" data-open="${b.id}">Details</button></div>
      </div>
      <div class="muted" style="font-size:13px">Waiting since ${esc(dateTime(b.created_at))}</div>
      ${opts.length ? `
        <div class="rec"><span class="tag">Recommended</span> <b>${esc(opts[0].car.name)} at ${esc(shortTime(opts[0].slot))}</b><span class="muted">: ${esc(reason(opts[0]))}.</span></div>
        <div class="tbl-wrap"><table class="tbl opts stack"><thead><tr><th>Time</th><th>Compared to wanted</th><th>Car</th><th>Distance</th><th></th></tr></thead><tbody>
        ${opts.map((o, i) => `<tr class="${i === 0 ? "best" : ""}">
          <td class="num st-title"><b>${esc(shortTime(o.slot))}</b></td>
          <td class="st-diff" data-label="Compared to wanted">${o.diff === 0 ? `<span class="pill confirmed">Exact time</span>` : esc(diffText(o.diff))}</td>
          <td class="st-car" data-label="Car">${esc(o.car.name)}${o.home ? ` <span class="pill confirmed">their car</span>` : ""}</td>
          <td class="st-full" data-label="Distance">${o.info ? `<span class="dist ${distClass(o.info.d)}">${o.info.d < 0.1 ? "Same area" : o.info.d.toFixed(1) + " km"}</span> <span class="muted" style="font-size:13px">from ${esc(o.info.from)}</span>` : `<span class="muted">No location</span>`}</td>
          <td class="st-act" style="text-align:end"><button class="btn small ${i === 0 ? "good" : ""}" data-place="${b.id}|${o.car.id}|${o.slot}">Place</button></td></tr>`).join("")}
        </tbody></table></div>
        ${opts.length > 1 ? `<button class="btn small wmore" data-wmore="${opts.length - 1}">Show ${opts.length - 1} more time${opts.length > 2 ? "s" : ""}</button>` : ""}`
        : `<div class="note">No free place within two hours of ${esc(shortTime(hhmm(b.preferred_time)))}. Free a spot on the Schedule, or let a nearby car take an extra visit (tap an empty or full spot on the Schedule).</div>`}
      <div><button class="btn small danger" data-remove="${b.id}">Remove from waitlist</button></div>
    </div>`;
  }

  // ===== Route map =====
  function viewRoutes() {
    const carId = ensureCar("routeCar");
    const stops = carId ? route(carId) : [];
    const prevView = S.map && S.map._carId === carId ? { c: S.map.getCenter(), z: S.map.getZoom() } : null;
    if (S.map) { S.map.remove(); S.map = null; }
    $("main").innerHTML = intro("Route map", "One car's visits in order on the map. Orange distances mean a long drive between two stops. Press Move to put that family somewhere better.") +
      carChips(carId, "data-routecar") +
      `<div class="route-grid"><div id="route-map"></div><div class="panel">
        <h3>${esc(carName(carId))} · ${stops.length} visit${stops.length === 1 ? "" : "s"}</h3>
        ${stops.map((b, i) => {
          const d = i ? km(...point(stops[i - 1]), ...point(b)) : null;
          return `<div class="stop"><span class="no">${i + 1}</span>
            <div><b>${esc(shortTime(hhmm(b.slot_time)))} · ${esc(b.name)}</b><div class="hop ${d != null && d > hopLimit() ? "far" : ""}">${esc(areaName(b.area_id))}${d != null ? ` · ${d.toFixed(1)} km from stop&nbsp;${i}` : ""}${b.lat == null ? " · no pin, using area centre" : ""}</div></div>
            <button class="btn small" data-moveit="${b.id}">Move</button></div>`;
        }).join("") || `<div class="empty">No visits for this car yet.</div>`}
      </div></div>`;
    $("main").querySelectorAll("[data-routecar]").forEach((el) => (el.onclick = () => { S.routeCar = Number(el.dataset.routecar); render(); }));
    $("main").querySelectorAll("[data-moveit]").forEach((el) => (el.onclick = () => { S.moving = el.dataset.moveit; S.tab = "schedule"; render(); scrollTo(0, 0); }));

    const map = L.map("route-map", { scrollWheelZoom: true });
    map._carId = carId;
    S.map = map;
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    const pts = [];
    stops.forEach((b, i) => {
      const p = point(b);
      if (p[0] == null) return;
      pts.push(p);
      L.marker(p, { icon: L.divIcon({ className: "", html: `<div class="pin-num">${i + 1}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
        .addTo(map).bindPopup(`<b>${esc(shortTime(hhmm(b.slot_time)))} · ${esc(b.name)}</b><br>${esc(areaName(b.area_id))}${b.address_details ? "<br>" + esc(b.address_details) : ""}`);
    });
    if (pts.length > 1) L.polyline(pts, { color: "#8c1d23", weight: 3, opacity: 0.7, dashArray: "6 6" }).addTo(map);
    if (prevView) map.setView(prevView.c, prevView.z);
    else if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
    else map.setView([31.965, 35.88], 12);
  }

  // ===== Donations =====
  // Pick a car; its families show in time order with the amount and how they paid, saved as you type.
  // Works the same as December's Donations page.
  // Donations, one car at a time (the same as December). Recording what a family gave (or Didn't pay)
  // is the only way a booking becomes Visited; clearing it puts the booking back to Confirmed.
  // Each car also has one expenses total, which gives the net income.
  const payFor = (b) => {
    S.donCar = b.car_id; S.tab = "donations"; render(); scrollTo(0, 0);
    const r = $("main").querySelector(`[data-pay="${b.id}"]`);
    if (r) { r.scrollIntoView({ block: "center" }); r.querySelector("input")?.focus(); }
  };
  const expOf = (carId) => Number((S.expenses || []).find((x) => x.car_id === carId)?.amount || 0);
  const allExpenses = () => activeCars().reduce((n, c) => n + expOf(c.id), 0);
  function viewDonations() {
    const carId = ensureCar("donCar");
    const visits = S.bookings.filter((b) => ACTIVE.includes(b.status));
    const list = carId ? route(carId) : [];
    const car = carById(carId);
    const howOpts = (b) => `<option value="">Not recorded</option>` + Object.entries(HOW).map(([k, t]) => `<option value="${k}" ${howOf(b) === k ? "selected" : ""}>${t}</option>`).join("");
    const row = (b) => `<div class="prow" data-pay="${b.id}">
        <span class="ptime num">${esc(shortTime(hhmm(b.slot_time)))}</span>
        <span class="pwho"><span class="pname"><b>${esc(b.name)}</b></span><span class="muted">${esc(areaName(b.area_id))}${b.payment_method ? ` · said ${esc(PAY[b.payment_method])}` : ""} · <span class="pill ${b.status}" data-pill>${STATUS[b.status]}</span><span data-pre>${preTag(b)}</span></span></span>
        <input type="number" min="0" step="0.5" inputmode="decimal" data-k="amount" value="${howOf(b) && howOf(b) !== "none" ? b.amount : ""}" placeholder="JD" aria-label="Amount (JD) for ${esc(b.name)}">
        <select data-k="how" aria-label="How ${esc(b.name)} paid">${howOpts(b)}</select>
        <span class="saved" data-saved></span></div>`;
    const recorded = (l) => l.filter((b) => howOf(b));
    // Prepaid: paid before Christmas Eve, not visited yet. From the night itself it gets a "Mark visited" button.
    const early = todayJo() < S.settings.event_date;
    const preTag = (b) => (howOf(b) && b.status !== "done" ? ` <span class="pill prepaid">Prepaid</span>${!early ? ` <button type="button" class="btn small good" data-visited>Mark visited</button>` : ""}` : "");
    const expBox = !car ? "" : S.expenses ? `<div class="pexp">
        <label class="f"><span>${esc(car.name)}'s expenses (JD)</span><input id="exp-amt" type="number" min="0" step="0.5" inputmode="decimal" value="${expOf(car.id) || ""}" placeholder="0"></label>
        <span class="saved" id="exp-saved"></span>
        <p class="pnet" id="pnet"></p></div>`
      : `<p class="muted" style="margin:0">Expenses need a database update: run supabase/santa-expenses.sql in Supabase › SQL Editor.</p>`;
    $("main").innerHTML = intro("Donations", "Pick a car. Recording what a family gave marks the visit as Visited (before the visit's day, it's saved as Prepaid). Everything saves as you type.") + `
      <div class="tiles" id="pay-tiles"></div>
      <p class="muted paysplit" id="pay-split"></p>
      ${carChips(carId, "data-doncar")}
      <div class="panel"><h3>${esc(carName(carId))}${car?.driver ? ` · ${esc(car.driver)}` : ""}</h3>
        ${list.length ? `<div class="plist">${list.map(row).join("")}</div>` : `<div class="empty">No visits for this car.</div>`}
        ${expBox}
      </div>
      <div class="panel"><div class="row"><h3 style="flex:1">By car</h3><button class="btn small" id="don-xls">Export to Excel</button></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Car</th><th>Paid</th><th>Donations</th><th>Expenses</th><th>Net</th></tr></thead><tbody id="by-car"></tbody></table></div></div>`;
    const sum = (l) => l.reduce((n, b) => n + (Number(b.amount) || 0), 0);
    const totals = () => {
      const got = recorded(visits), spent = allExpenses();
      $("pay-tiles").innerHTML = `<div class="tile money"><b>${jd(sum(got))}</b><span>Donations</span></div>
        <div class="tile"><b>${jd(spent)}</b><span>Expenses</span></div>
        <div class="tile ${sum(got) - spent < 0 ? "call" : "money"}"><b>${jd(sum(got) - spent)}</b><span>Net income</span></div>
        <div class="tile"><b>${got.length} <span class="muted" style="font-size:16px">of ${visits.length}</span></b><span>Visits with a payment recorded</span></div>`;
      $("pay-split").textContent = Object.entries(PAY).map(([k, t]) => `${t} ${jd(sum(got.filter((b) => howOf(b) === k)))}`).join(" · ");
      const line = (l, e) => `<td class="num">${recorded(l).length} of ${l.length}</td><td class="num">${jd(sum(recorded(l)))}</td><td class="num">${jd(e)}</td><td class="num"><b>${jd(sum(recorded(l)) - e)}</b></td>`;
      $("by-car").innerHTML = activeCars().map((c) => `<tr><td>${esc(c.name)}</td>${line(route(c.id), expOf(c.id))}</tr>`).join("")
        + (activeCars().length >= 2 ? `<tr class="total"><td><b>Total</b></td>${line(activeCars().flatMap((c) => route(c.id)), spent)}</tr>` : "");
      if ($("pnet")) $("pnet").innerHTML = `Donations ${jd(sum(recorded(list)))} · Expenses ${jd(expOf(car.id))} · <b>Net ${jd(sum(recorded(list)) - expOf(car.id))}</b>`;
    };
    totals();
    $("main").querySelectorAll("[data-doncar]").forEach((el) => (el.onclick = () => { S.donCar = Number(el.dataset.doncar); render(); }));
    $("don-xls").onclick = exportDonations;
    $("main").querySelectorAll("[data-pay]").forEach((r) => {
      const b = bookingById(r.dataset.pay), amt = r.querySelector("[data-k=amount]"), how = r.querySelector("[data-k=how]"), saved = r.querySelector("[data-saved]");
      let timer;
      const save = async (typing) => {
        // An amount with no method takes what they said they'd pay with; Didn't pay has no amount.
        if (amt.value !== "" && Number(amt.value) > 0 && !how.value) how.value = b.payment_method || "cash";
        if (how.value === "none" && early && b.status !== "done") { how.value = howOf(b); saved.textContent = ""; return toast("Didn't pay can only be chosen on Christmas Eve."); }
        if (how.value === "none") amt.value = "";
        const full = how.value === "none" || (how.value && Number(amt.value) > 0), empty = !how.value && amt.value === "";
        if (!full && !empty) { if (!typing) saved.textContent = "Add the amount"; return; }
        // Recorded = Visited (Prepaid, status unchanged, before Christmas Eve). Cleared = back to Confirmed.
        const patch = full ? { ...payPatch(how.value, how.value === "none" ? 0 : Number(amt.value)), status: early && b.status !== "done" ? b.status : "done" }
          : { ...payPatch("", null), status: b.status === "done" ? "confirmed" : b.status };
        if (patch.amount === (b.amount == null ? null : Number(b.amount)) && (patch.donation_method ?? null) === (b.donation_method ?? null) && patch.status === b.status) { saved.textContent = ""; return; }
        const before = { status: b.status, amount: b.amount ?? null, donation_method: b.donation_method ?? null, paid: !!b.paid };
        saved.textContent = "Saving…";
        const { error } = await sb.from("bookings").update({ ...patch, updated_by: S.me }).eq("id", b.id);
        if (error) { saved.textContent = ""; return toast("Not saved: " + error.message); }
        Object.assign(b, patch);
        saved.textContent = "Saved";
        const pill = r.querySelector("[data-pill]");
        pill.className = `pill ${b.status}`; pill.textContent = STATUS[b.status];
        r.querySelector("[data-pre]").innerHTML = preTag(b); wireVisited(r, b);
        if (before.status !== b.status) toast(`${b.name}: ${STATUS[b.status]}`, () => update(b, before, true));
        else if (full && before.amount == null) toast(`${b.name}: Prepaid. Mark them visited here on Christmas Eve.`);
        totals();
        S.pendingRender = true;
      };
      amt.oninput = () => { clearTimeout(timer); timer = setTimeout(() => save(true), 700); };
      amt.onchange = () => { clearTimeout(timer); save(); };
      how.onchange = () => { if (!how.value) amt.value = ""; save(); };
      wireVisited(r, b);
    });
    function wireVisited(r, b) {
      const btn = r.querySelector("[data-visited]");
      if (btn) btn.onclick = async () => {
        const before = { status: b.status };
        if (await update(b, { status: "done" }, true)) toast(`${b.name}: Visited`, () => update(b, before, true));
      };
    }
    const ea = $("exp-amt");
    if (ea) {
      let timer;
      const saveExp = async () => {
        const val = ea.value === "" ? 0 : Number(ea.value);
        if (!(val >= 0)) return ($("exp-saved").textContent = "Check the amount");
        if (val === expOf(car.id)) return;
        $("exp-saved").textContent = "Saving…";
        const { error } = val ? await sb.from("eve_expenses").upsert({ car_id: car.id, amount: val })
          : await sb.from("eve_expenses").delete().eq("car_id", car.id);
        if (error) { $("exp-saved").textContent = ""; return toast("Not saved: " + error.message); }
        S.expenses = S.expenses.filter((x) => x.car_id !== car.id).concat(val ? [{ car_id: car.id, amount: val }] : []);
        $("exp-saved").textContent = "Saved";
        totals();
      };
      ea.oninput = () => { clearTimeout(timer); timer = setTimeout(saveExp, 700); };
      ea.onchange = () => { clearTimeout(timer); saveExp(); };
    }
  }
  function exportDonations() {
    logEvent("exported", "Exported donations to Excel");
    const rows = S.bookings.filter((b) => ACTIVE.includes(b.status)).sort((a, b) => (a.car_id || 99) - (b.car_id || 99) || toMin(hhmm(a.slot_time) || "23:59") - toMin(hhmm(b.slot_time) || "23:59"))
      .map((b) => ({ Car: carName(b.car_id), Time: b.slot_time ? label(hhmm(b.slot_time)) : "", Family: b.name, Phone: b.phone, Area: areaName(b.area_id), Ref: b.ref, Status: STATUS[b.status],
        "Said they'd pay by": PAY[b.payment_method], "Amount (JD)": howOf(b) && howOf(b) !== "none" ? Number(b.amount) : "", "How they paid": howOf(b) ? HOW[howOf(b)] : "" }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Donations");
    const got = S.bookings.filter((b) => ACTIVE.includes(b.status) && howOf(b) && howOf(b) !== "none");
    const sum = (f) => got.filter(f).reduce((s, b) => s + Number(b.amount), 0);
    const totals = [{ What: "Total donations", "Amount (JD)": sum(() => true) },
      ...Object.entries(PAY).map(([k, v]) => ({ What: v, "Amount (JD)": sum((b) => howOf(b) === k) })),
      { What: "Expenses", "Amount (JD)": allExpenses() },
      { What: "Net income", "Amount (JD)": sum(() => true) - allExpenses() }];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(totals), "Totals");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(activeCars().map((c) => ({ Car: c.name, "Donations (JD)": sum((b) => b.car_id === c.id),
      "Expenses (JD)": expOf(c.id), "Net (JD)": sum((b) => b.car_id === c.id) - expOf(c.id) }))), "By car");
    XLSX.writeFile(wb, `santa-donations-${todayJo()}.xlsx`);
  }

  // ===== Print (driver sheets) =====
  // Driver sheets (the same as December's): time, name, phone, area and directions only.
  const eveLong = () => new Date(S.settings.event_date + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const stopsOf = (carId) => route(carId).map((b) => ({ time: clock(hhmm(b.slot_time)), name: b.name, phone: b.phone,
    area: areaName(b.area_id), details: b.address_details, pin: b.lat != null, url: b.lat != null ? navUrl(b) : b.maps_link || "", paid: !paidText(b) ? "" : howOf(b) === "none" ? "Didn't pay" : `Paid ${paidText(b)}` }));
  const crewOf = (carId) => (S.crew || []).find((x) => x.car_id === carId) || null;
  function waText(car) {
    const n = route(car.id).length;
    return driverText({ title: `${car.name} · Christmas Eve, ${eveLong()}`, sub: [car.driver ? `Driver: ${car.driver}` : "", `${n} ${n === 1 ? "stop" : "stops"}`].filter(Boolean).join(" · "), stops: stopsOf(car.id) });
  }
  function viewPrint() {
    const carId = ensureCar("printCar");
    const car = carById(carId);
    $("main").innerHTML = intro("Driver packages", "Each car's printed package (front sheet, stops and route map), or its stops sent to the driver on WhatsApp.") +
      carChips(carId, "data-printcar") + (car ? sheetPanel({ title: car.name, driver: car.driver, phone: car.phone, stops: stopsOf(car.id), printId: "pdf-one", printSub: "Front sheet, stops and route map",
        copyId: "copy-wa", waHref: waNumber(car.phone) ? waLink(car.phone, waText(car)) : "", noPhone: "add it in Setup › Crew" }) : `<div class="panel"><p class="muted" style="margin:0">No cars yet.</p></div>`)
      + allCarsPanel({ cars: activeCars().length, stops: activeCars().reduce((n, c) => n + route(c.id).length, 0), pdfId: "pdf-all" });
    $("main").querySelectorAll("[data-printcar]").forEach((el) => (el.onclick = () => { S.printCar = Number(el.dataset.printcar); render(); }));
    if ($("sc-nophone")) $("sc-nophone").onclick = () => { S.crewCar = car.id; S.tab = "setup"; render(); $("crew-panel")?.scrollIntoView({ block: "start" }); };
    if ($("pdf-one")) $("pdf-one").onclick = (e) => downloadCars([car], e.currentTarget);
    $("pdf-all").onclick = (e) => downloadCars(activeCars(), e.currentTarget);
    if ($("pv-print")) $("pv-print").onclick = () => overlay("modal pv", `${esc(car.name)} PDF`, `<div class="pv-wrap" id="pv-wrap"><p class="muted">Preparing the package and map…</p></div>`,
      `<button class="btn primary" id="pv-go">Download ${esc(car.name)} (PDF)</button><button class="btn" id="pv-close">Close</button>`, async (close) => {
        $("pv-close").onclick = close; $("pv-go").onclick = (e) => downloadCars([car], e.currentTarget);
        const html = await carPackage(car); if ($("pv-wrap")) showPages($("pv-wrap"), html);
      });
    if ($("pv-msg")) $("pv-msg").onclick = () => overlay("modal pv-msg", `Message for ${esc(car.driver || car.name)}`, `<pre class="wa">${waPreview(waText(car))}</pre>`,
      `<button class="btn primary" id="pv-copy">Copy message</button><button class="btn" id="pv-close">Close</button>`, (close) => {
        $("pv-close").onclick = close; $("pv-copy").onclick = async () => { if (await copyText(waText(car))) { toast("Copied. Paste it in WhatsApp."); close(); } else toast("Couldn't copy here."); };
      });
    if ($("copy-wa")) $("copy-wa").onclick = async () => {
      if (await copyText(waText(car))) { toast("Copied. Paste it in WhatsApp."); logEvent("copied", `Copied the WhatsApp route for ${car.name}`); }
      else toast("Couldn't copy here. Use Send on WhatsApp instead.");
    };
  }
  // ===== Christmas letter: the day-before WhatsApp message (Arabic), one family at a time =====
  // It confirms the family's time and booking number and carries the Christmas letter. Pressing Send
  // opens WhatsApp with it ready; the press marks the family Sent (eve_letters). Who sent it goes to the
  // activity log for owners; the team only sees Sent. Undo clears a press made by mistake.
  const AR_DAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const AR_MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
  const arDigits = (n) => String(n).replace(/\d/g, (x) => "٠١٢٣٤٥٦٧٨٩"[x]);
  const RLM = "\u200F"; // keeps WhatsApp's list lines right to left
  // ph = a general preview with placeholders instead of a family's name, time and booking number.
  function letterText(b, ph) {
    const ev = S.settings.event_date, d = new Date(ev + "T12:00:00Z");
    const eve = new Date(d.getTime() - 864e5).toISOString().slice(0, 10), today = todayJo();
    const when = `${AR_DAYS[d.getUTCDay()]} ${arDigits(d.getUTCDate())} ${AR_MONTHS[d.getUTCMonth()]}`;
    const day = today === ev ? `اليوم، ${when}،` : today === eve ? `غداً، ${when}،` : `يوم ${when}،`;
    const a = toMin(hhmm(b.slot_time)), z = a + S.settings.slot_minutes;
    const clk = (m) => `${(Math.floor(m / 60) % 12) || 12}:${String(m % 60).padStart(2, "0")}`;
    const per = (m) => (m % 1440 < 720 ? "صباحاً" : "مساءً");
    const time = ph ? "(الوقت)" : per(a) === per(z) ? `${clk(a)} و ${clk(z)} ${per(z)}` : `${clk(a)} ${per(a)} و ${clk(z)} ${per(z)}`;
    return [
      `مساء الخير ${ph ? "(اسم العائلة)" : b.name.trim()} 🎄`,
      "",
      `نؤكد لكم زيارة بابا نويل ${day} بين الساعة ${time}.`,
      `رقم الحجز: ${ph ? "(رقم الحجز)" : b.ref}`,
      "",
      "في هذه الأيام المباركة، ومع اقتراب عيد ميلاد ربّنا يسوع المسيح، نأتي إليكم حاملين رسالة هذا العيد المجيد؛ رسالة نورٍ يولد في العتمة، ومحبةٍ تُزرع في القلوب، وعطاءٍ يعيد الأمل لمن هم بأمسّ الحاجة إليه.",
      "",
      `نحن مجموعة كشافة ومرشدات الروم الأرثوذكس - الصويفية، مجموعة شبابية غير ربحية تأسست عام ${arDigits(2008)}، وتضم اليوم أكثر من ${arDigits(160)} كشافًا وقائدًا. نلتقي أسبوعيًا في إطار كنسي وتربوي لتنشئة الأطفال على القيم المسيحية والخدمة والمسؤولية تجاه الآخر.`,
      "",
      "بدعمكم الكريم نستطيع:",
      ...["مساندة العائلات المحتاجة في جزء من الرسوم المدرسية والمستلزمات الأساسية", "تمكين الأطفال غير القادرين من الاستمرار في النشاط الكشفي",
        "زيارة دور المسنين ومشاركتهم فرح الميلاد", "دعم الفرقة الموسيقية الكشفية في خدمة الكنيسة والمجتمع", "تجهيز مكان اجتماعاتنا وتأمين مستلزمات الأنشطة"].map((x) => `${RLM}• ${x}`),
      "",
      "دعمكم شراكة في رسالة، وأثره يبقى في قلوب الأجيال القادمة. نشكر لكم محبتكم، ونتطلع لزيارتكم لنحمل إلى بيتكم بعضًا من نور الميلاد.",
      "",
      "ميلادٌ مجيد، وكل عام وأنتم بخير 🎄✨",
      "",
      "مجموعة كشافة ومرشدات الروم الأرثوذكس - الصويفية",
    ].join("\n");
  }
  const letterOf = (id) => (S.letters || []).find((x) => x.booking_id === id);
  const letterFamilies = (carId) => S.bookings.filter((b) => b.car_id === carId && b.status === "confirmed" && b.slot_time)
    .sort((a, b) => toMin(hhmm(a.slot_time)) - toMin(hhmm(b.slot_time)) || a.name.localeCompare(b.name));
  async function loadLetters() {
    const r = await sb.from("eve_letters").select("*");
    S.letters = r.error ? null : r.data || [];
    S.lettersAt = Date.now();
  }
  function viewLetters() {
    // Pick up what teammates sent (at most every 20 seconds while the page is open).
    if (S.letters !== null && Date.now() - (S.lettersAt || 0) > 20000) {
      S.lettersAt = Date.now();
      loadLetters().then(() => { if (S.tab === "letters") render(); });
    }
    const carId = ensureCar("letterCar"), car = carById(carId);
    const fams = car ? letterFamilies(car.id) : [];
    const sentN = (id) => letterFamilies(id).filter((b) => letterOf(b.id)).length;
    $("main").innerHTML = intro("Christmas letter", "The day-before message to each confirmed family, in Arabic: it confirms their time and booking number and carries the Christmas letter. Send opens WhatsApp with it ready; press Send there.") +
      `<div class="chips">${activeCars().map((c) => `<button class="chip" data-lettercar="${c.id}" aria-pressed="${c.id === carId}">${esc(c.name)}<span class="n">${sentN(c.id)}/${letterFamilies(c.id).length}</span></button>`).join("")}</div>
      ${S.letters === null ? `<p class="muted" style="margin:0">Sent ticks need a database update: run supabase/santa-letters.sql in Supabase › SQL Editor. Sending works already.</p>` : ""}
      <div class="panel">${fams.length ? `<div class="lt-list">${fams.map((b) => { const l = letterOf(b.id), ok = waNumber(b.phone);
        return `<div class="lt-row${l ? " sent" : ""}">
          <div class="lt-who"><b>${esc(shortTime(hhmm(b.slot_time)))} · ${esc(b.name)}</b><span class="muted"><span class="num">${esc(b.phone)}</span> · ${esc(b.ref)}</span></div>
          <div class="lt-act">${!ok ? `<span class="muted">No valid mobile</span>`
            : l ? `<span class="lt-ok">Sent ✓</span><a class="btn small" href="${waLink(b.phone, letterText(b))}" target="_blank" rel="noopener" data-again="${b.id}">Send again</a><button class="btn small" data-undo="${b.id}">Undo</button>`
            : `<a class="btn primary small" href="${waLink(b.phone, letterText(b))}" target="_blank" rel="noopener" data-send="${b.id}">Send Christmas letter</a>`}</div></div>`; }).join("")}</div>`
        : `<p class="muted" style="margin:0">No confirmed families in ${esc(car?.name || "this car")} yet.</p>`}</div>
      ${fams.length ? `<details class="panel lt-preview"><summary>See the message</summary><p class="muted" style="margin:0 0 10px">Each family gets their own name, time and booking number.</p><pre class="wa" dir="rtl">${esc(letterText(fams[0], true))}</pre></details>` : ""}`;
    $("main").querySelectorAll("[data-lettercar]").forEach((el) => (el.onclick = () => { S.letterCar = Number(el.dataset.lettercar); render(); }));
    $("main").querySelectorAll("[data-send]").forEach((el) => (el.onclick = () => markLetter(el.dataset.send)));
    $("main").querySelectorAll("[data-again]").forEach((el) => (el.onclick = (e) => {
      const b = bookingById(el.dataset.again), l = letterOf(b.id);
      const at = new Date(l.sent_at).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
      if (!confirm(`${b.name} was already sent the letter at ${at}. Send it again?`)) return e.preventDefault();
      markLetter(b.id);
    }));
    $("main").querySelectorAll("[data-undo]").forEach((el) => (el.onclick = async () => {
      const b = bookingById(el.dataset.undo);
      const { error } = await sb.from("eve_letters").delete().eq("booking_id", b.id);
      if (error) return toast("Not undone: " + error.message);
      S.letters = S.letters.filter((x) => x.booking_id !== b.id); render(); toast(`${b.name} is back to not sent.`);
    }));
  }
  // Record a press of Send (WhatsApp opens from the link itself). A second press counts as sent again.
  async function markLetter(id) {
    if (S.letters === null) return;
    const cur = letterOf(id), at = new Date().toISOString();
    let r = cur ? await sb.from("eve_letters").update({ sends: cur.sends + 1, sent_at: at }).eq("booking_id", id).select().single()
      : await sb.from("eve_letters").insert({ booking_id: id }).select().single();
    if (r.error && !cur) { await loadLetters(); const now = letterOf(id); if (now) r = await sb.from("eve_letters").update({ sends: now.sends + 1, sent_at: at }).eq("booking_id", id).select().single(); }
    if (r.error) return toast("Sent, but not ticked: " + r.error.message);
    S.letters = S.letters.filter((x) => x.booking_id !== id).concat([r.data]);
    render();
  }
  // One car's package: the front sheet (areas, crew, expenses), its stops, then its route map.
  async function carPackage(c) {
    const date = `Christmas Eve, ${eveLong()} ${S.settings.event_date.slice(0, 4)}`, stops = stopsOf(c.id);
    const img = await routeMap(route(c.id).map((b, i) => { const [lat, lng] = point(b); return { lat, lng, n: i + 1 }; }));
    return carFront({ title: c.name, date, crew: crewOf(c.id), driver: c.driver, phone: c.phone, stops })
      + driverSheet({ title: c.name, date, driver: c.driver, phone: c.phone, stops })
      + mapPage({ title: c.name, date, driver: c.driver, phone: c.phone, stops, img });
  }
  // Download one car's package as its PDF, or every car's as one zip with a PDF for each.
  async function downloadCars(cars, btn) {
    const b = btn?.querySelector("b") || btn, label = b?.textContent;
    if (btn) { btn.disabled = true; b.textContent = "Preparing…"; }
    toast(cars.length > 1 ? `Making ${cars.length} PDFs, one per car. This takes a moment.` : `Making ${cars[0].name}'s PDF…`);
    try {
      const files = [];
      for (const c of cars) files.push({ name: `${c.name} Christmas Eve`, html: await carPackage(c) });
      await downloadPdfs(files, `Christmas Eve car packages ${S.settings.event_date.slice(0, 4)}`);
      toast(cars.length > 1 ? "Downloaded: one zip with a PDF for each car." : "Downloaded.");
    } catch (err) { console.error(err); toast("Couldn't make the PDF: " + err.message); }
    if (btn) { btn.disabled = false; b.textContent = label; }
  }
  // Reports: the financial PDFs (reports.js, the same in both admins).
  const viewReports = () => SantaReports.view($("main"), { sb, overlay, toast });
  // Excel export (from the side panel or More), with a confirmation, the same as December.
  function exportXls() {
    if (!window.XLSX) return toast("The Excel tool didn't load. Check your connection and refresh.");
    const n = S.bookings.length;
    modal("Export to Excel", `<p style="margin:0">Download all ${n} Christmas Eve ${n === 1 ? "booking" : "bookings"} as an Excel file?</p>
      <p class="muted" style="margin:0">It has every booking, a sheet for each car, the waitlist, and the donations. Keep it private: it has names and phone numbers.</p>`,
      `<button class="btn primary" id="x-go">Download</button><button class="btn" id="x-no">Cancel</button>`, (close) => {
        $("x-no").onclick = close;
        $("x-go").onclick = () => { close(); exportAll(); };
      });
  }
  function exportAll() {
    const row = (b) => ({
      Ref: b.ref, Time: b.slot_time ? label(hhmm(b.slot_time)) : "", Car: b.car_id ? carName(b.car_id) : "", Status: STATUS[b.status],
      Name: b.name, Phone: b.phone, Email: b.email, Area: areaName(b.area_id), Address: b.address_details, Directions: b.lat != null ? navUrl(b) : "", "Family's map link": b.maps_link,
      Gift: b.gift_message, Notes: b.notes, "Said they'd pay by": PAY[b.payment_method], "Amount (JD)": howOf(b) && howOf(b) !== "none" ? Number(b.amount) : "", "How they paid": howOf(b) ? HOW[howOf(b)] : "",
      "Wanted time": label(hhmm(b.preferred_time)), "Team notes": b.admin_notes, Booked: dateTime(b.created_at),
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.bookings.map(row)), "All bookings");
    // Excel sheet names: no : \\ / ? * [ ], at most 31 characters, and all different.
    const used = new Set(["all bookings", "waitlist"]);
    const sheetName = (n) => {
      let base = String(n).replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 28) || "Car", name = base;
      for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
      used.add(name.toLowerCase());
      return name;
    };
    for (const c of activeCars()) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(route(c.id).map(row)), sheetName(c.name));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(S.bookings.filter((b) => b.status === "waitlist").map(row)), "Waitlist");
    XLSX.writeFile(wb, `santa-bookings-${todayJo()}.xlsx`);
    logEvent("exported", "Exported all bookings to Excel");
  }

  // ===== Activity log (read-only) =====
  const LOG_FIELDS = {
    car_id: "car", car2_id: "second car", slot_time: "time", area_id: "area", preferred_time: "wanted time", payment_method: "donation method",
    amount: "donation (JD)", donation_method: "gave by", collected_by: "collected by", admin_notes: "team notes",
    gift_message: "message for Santa", address_details: "address", maps_link: "Google Maps link", lat: "pin latitude", lng: "pin longitude",
    name_en: "name", name_ar: "Arabic name", start_time: "starts", end_time: "ends", sort: "column position", active: "running",
    event_date: "date", slot_minutes: "minutes per visit", default_capacity: "visits per car", cutoff_hours: "booking cutoff (hours)",
    borrow_km: "help distance (km)", booking_open: "booking form open", contact_phone: "contact phone", cliq_alias: "CliQ alias",
    price_note: "donation note", blocked: "blocked", capacity: "visits allowed", handled: "replied", paid: "donation received",
  };
  const HIDE_FIELDS = new Set(["id", "created_at", "updated_at", "updated_by", "lang", "ref", "name_ar"]);
  const who = (a) => (a === "Website" ? "Website visitor" : a);
  function fieldValue(k, v) {
    if (v == null || v === "") return "-";
    if (k === "car_id" || k === "car2_id" || k === "collected_by") return carName(v);
    if (k === "area_id") return areaName(v);
    if (k === "status") return STATUS[v] || v;
    if (/_time$/.test(k)) return shortTime(hhmm(v));
    if (k === "payment_method" || k === "donation_method") return PAY[v] || v;
    if (typeof v === "boolean") return v ? "yes" : "no";
    return String(v);
  }
  const fieldLabel = (k) => LOG_FIELDS[k] || k.replace(/_/g, " ");
  function logSentence(r) {
    const c = r.changes || {}, lbl = esc(r.label || "");
    const msgLbl = lbl.charAt(0).toLowerCase() + lbl.slice(1);   // "Message from Rana" -> "message from Rana"
    const bk = r.entity === "booking" && r.entity_id && bookingById(r.entity_id) ? `<button class="btn link" data-open="${r.entity_id}">${lbl}</button>` : `<b>${lbl}</b>`;
    switch (r.entity) {
      case "booking":
        if (r.action === "created") return r.actor === "Website" ? `booked a visit: ${bk}` : `added a booking: ${bk}`;
        if (r.action === "deleted") return `deleted the booking ${bk}`;
        if (c.status && Object.keys(c).length === 1) return `marked ${bk} as <b>${esc(STATUS[c.status[1]] || c.status[1])}</b>`;
        if ((c.car_id || c.slot_time) && Object.keys(c).every((k) => ["car_id", "slot_time", "status"].includes(k))) return `moved ${bk}`;
        if (c.status && c.status[1] === "done") return `marked ${bk} as <b>Visited</b>${c.amount ? ` (${esc(Number(c.amount[1]) === 0 ? "didn't pay" : jd(c.amount[1]))})` : ""}`;
        if (c.status && c.status[0] === "done") return `cleared the payment for ${bk} (back to <b>${esc(STATUS[c.status[1]] || c.status[1])}</b>)`;
        if (c.amount || c.donation_method || c.collected_by) return `recorded a donation for ${bk}`;
        return `changed ${bk}`;
      case "time slot":
        if (r.action !== "changed") return c.blocked ? `${r.action === "deleted" ? "reset" : "blocked"} <b>${lbl}</b>` : `changed how many visits <b>${lbl}</b> allows`;
        if (Array.isArray(c.blocked)) return `${c.blocked[1] ? "blocked" : "unblocked"} <b>${lbl}</b>`;
        return `changed how many visits <b>${lbl}</b> allows`;
      case "car": return r.action === "created" ? `added <b>${lbl}</b>` : r.action === "deleted" ? `removed <b>${lbl}</b>` : `changed <b>${lbl}</b>`;
      case "area": return r.action === "created" ? `added the area <b>${lbl}</b>` : r.action === "deleted" ? `removed the area <b>${lbl}</b>` : `changed the area <b>${lbl}</b>`;
      case "settings": return `changed the night settings`;
      case "message":
        if (r.action === "created") return r.actor === "Website" ? `sent a message on the Contact page (<b>${esc(c.name || "")}</b>)` : `restored the ${msgLbl}`;
        if (c.handled) return `marked the ${msgLbl} as ${c.handled[1] ? "replied" : "not replied"}`;
        return `${r.action} the ${msgLbl}`;
      case "car crew": return `changed the crew for <b>${lbl}</b>`;
      case "christmas letter": { const lb = r.entity_id && bookingById(r.entity_id) ? `<button class="btn link" data-open="${r.entity_id}">${lbl}</button>` : `<b>${lbl}</b>`;
        return r.action === "created" ? `sent the Christmas letter to ${lb}` : r.action === "deleted" ? `undid the Christmas letter for ${lb}` : `sent the Christmas letter again to ${lb}`; }
      case "expense": return r.action === "deleted" ? `cleared the expenses for <b>${lbl}</b>` : `set the expenses for <b>${lbl}</b> to <b>${esc(jd(Array.isArray(c.amount) ? c.amount[1] : c.amount))}</b>`;
      case "team": { const t = r.label || r.action; return esc(t.charAt(0).toLowerCase() + t.slice(1)); }
      case "team member": return r.action === "created" ? `added <b>${lbl}</b> to the team` : r.action === "deleted" ? `removed <b>${lbl}</b> from the team` : `changed the team member <b>${lbl}</b>`;
      default: return `${esc(r.action)} ${esc(r.entity)} ${lbl}`;
    }
  }
  // A crew change in the log, as the crew now is: "Driver: Santa · With: George (Elf), Maya (Mama Santa)".
  const crewLog = (c) => {
    const ppl = (Array.isArray(c.people) ? c.people : []).map((x) => (x.role ? `${x.name} (${x.role})` : x.name)).join(", ");
    return `<div>${[c.driver_role ? `Driver's role: <b>${esc(c.driver_role)}</b>` : "", ppl ? `With: <b>${esc(ppl)}</b>` : ""].filter(Boolean).join(" · ") || "No crew"}</div>`;
  };
  function logDetails(r) {
    const c = r.changes;
    if (!c || r.entity === "team" || r.entity === "christmas letter") return "";
    if (r.entity === "car crew") return r.action === "deleted" ? "" : crewLog(c);
    if (r.action === "changed") {
      return Object.entries(c).filter(([k, [a, z]]) => !HIDE_FIELDS.has(k) && fieldValue(k, a) !== fieldValue(k, z)).map(([k, [a, z]]) =>
        `<div>${esc(fieldLabel(k))}: <span class="muted">${esc(fieldValue(k, a))}</span> → <b>${esc(fieldValue(k, z))}</b></div>`).join("");
    }
    // created / deleted: show the useful fields of the record
    const keys = r.entity === "booking" ? ["phone", "area_id", "slot_time", "car_id", "status", "payment_method", "preferred_time"]
      : r.entity === "message" ? ["phone", "email", "message"] : Object.keys(c).filter((k) => !HIDE_FIELDS.has(k));
    return `<div>${keys.filter((k) => c[k] != null && c[k] !== "").map((k) => `${esc(fieldLabel(k))}: <b>${esc(fieldValue(k, c[k]))}</b>`).join(" · ")}</div>`;
  }
  const LOG_KINDS = { all: "Everything", booking: "Bookings", "time slot": "Blocked times & visits allowed", car: "Cars", area: "Areas", settings: "Night settings", message: "Messages", expense: "Expenses", "car crew": "Crew", "christmas letter": "Christmas letters", team: "Sign-ins & exports", "team member": "Team changes" };
  async function loadLog(older) {
    let q = sb.from("activity_log").select("*").order("id", { ascending: false }).limit(500);
    if (older && S.log.length) q = q.lt("id", S.log[S.log.length - 1].id);
    const { data, error } = await q;
    if (error) { toast("Couldn't load the activity log: " + error.message); return; }
    // Prints and downloads aren't shown (older ones are still in the database).
    const rows = (data || []).filter((r) => r.action !== "printed");
    S.log = older ? S.log.concat(rows) : rows;
    S.logMore = data.length === 500;
    render();
  }
  async function logEvent(action, label) {
    const { error } = await sb.from("activity_log").insert({ actor: S.me, action, entity: "team", label });
    if (error) console.error("Activity log:", error.message);
  }
  function viewActivity() {
    if (!S.log) { $("main").innerHTML = intro("Activity log", "Loading…"); loadLog(); return; }
    const f = S.logF;
    const actors = [...new Set(S.log.map((r) => who(r.actor)))].sort();
    const qtext = f.q.trim().toLowerCase();
    const rows = S.log.filter((r) => (f.kind === "all" || r.entity === f.kind) && (!f.who || who(r.actor) === f.who) &&
      (!qtext || [r.label, who(r.actor), r.action, JSON.stringify(r.changes || {})].join(" ").toLowerCase().includes(qtext)));
    const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" });
    let last = "", html = "";
    for (const r of rows) {
      const d = day(r.at);
      if (d !== last) { html += `<h3 class="logday">${esc(d)}</h3>`; last = d; }
      const det = logDetails(r);
      html += `<div class="logrow ${r.action}"><span class="logtime num">${esc(timeJo(r.at, true))}</span>
        <div><div><b class="${r.actor === "Website" ? "web" : ""}">${esc(who(r.actor))}</b> ${logSentence(r)}</div>${det ? `<div class="logdet">${det}</div>` : ""}</div></div>`;
    }
    $("main").innerHTML = intro("Activity log", "Every Christmas Eve change, newest first: who did it, what changed, and when (Jordan time). Nobody can edit or delete this log.") + `
      <div class="row">
        <input class="grow" id="keep-logq" type="search" placeholder="Search names, booking numbers, changes…" value="${esc(f.q)}">
        <select id="log-kind" style="width:auto">${Object.entries(LOG_KINDS).map(([k, v]) => `<option value="${esc(k)}" ${f.kind === k ? "selected" : ""}>${v}</option>`).join("")}</select>
        <select id="log-who" style="width:auto"><option value="">Everyone</option>${actors.map((a) => `<option ${f.who === a ? "selected" : ""}>${esc(a)}</option>`).join("")}</select>
        <button class="btn" id="log-refresh">Refresh</button><button class="btn" id="log-xls">Export to Excel</button>
      </div>
      <div class="panel" style="gap:0">${html || `<div class="empty" style="border:0">Nothing matches.</div>`}</div>
      ${S.logMore ? `<div><button class="btn" id="log-older">Load older activity</button></div>` : ""}
      <p class="muted" style="margin:0;font-size:13px">Showing ${rows.length} of ${S.log.length} entries loaded.</p>`;
    $("keep-logq").oninput = (e) => { f.q = e.target.value; render(); };
    $("log-kind").onchange = (e) => { f.kind = e.target.value; render(); };
    $("log-who").onchange = (e) => { f.who = e.target.value; render(); };
    $("log-refresh").onclick = () => loadLog();
    if ($("log-older")) $("log-older").onclick = () => loadLog(true);
    $("log-xls").onclick = () => {
      const strip = (h) => h.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
      const out = rows.map((r) => ({ Date: new Date(r.at).toLocaleDateString("en-GB", { timeZone: TZ }), "Time (Jordan)": timeJo(r.at, true), Who: who(r.actor),
        What: strip(logSentence(r)), Details: strip(logDetails(r).replace(/<\/div><div>/g, "; ")) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(out), "Activity log");
      XLSX.writeFile(wb, `santa-activity-log-${todayJo()}.xlsx`);
      logEvent("exported", "Exported the activity log to Excel");
    };
    wireCommon();
  }

  // ===== Messages =====
  const msgPicked = new Set(); // messages ticked for "Delete selected"
  async function deleteMessages(ids) {
    const rows = S.messages.filter((m) => ids.includes(m.id));
    if (!rows.length) return;
    const { error } = await sb.from("messages").delete().in("id", ids);
    if (error) return toast("Not deleted: " + error.message);
    S.messages = S.messages.filter((m) => !ids.includes(m.id));
    ids.forEach((id) => msgPicked.delete(id));
    render();
    toast(rows.length === 1 ? `Deleted the message from ${rows[0].name}` : `Deleted ${rows.length} messages`, async () => {
      const { error: e2 } = await sb.from("messages").insert(rows);
      if (e2) { toast("Not undone: " + e2.message); return false; }
      S.messages = [...S.messages, ...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
      render();
    });
  }
  function viewMessages() {
    [...msgPicked].forEach((id) => { if (!S.messages.some((m) => m.id === id)) msgPicked.delete(id); });
    const n = msgPicked.size, all = S.messages.length > 0 && n === S.messages.length;
    const bar = S.messages.length ? `<div class="row" style="gap:10px;flex-wrap:wrap">
        <label class="row" style="gap:6px"><input type="checkbox" id="msg-all" ${all ? "checked" : ""}> Select all</label>
        <button class="btn small danger" id="msg-del-picked" ${n ? "" : "disabled"}>Delete selected${n ? ` (${n})` : ""}</button>
      </div>` : "";
    $("main").innerHTML = intro("Messages", "Notes sent from the Contact page. Tick them once someone has replied, and delete spam.") + bar +
      (S.messages.length ? `<div class="list">${S.messages.map((m) => `<div class="panel" style="gap:6px;${m.handled ? "opacity:.6" : ""}">
        <div class="row"><input type="checkbox" data-pick="${m.id}" ${msgPicked.has(m.id) ? "checked" : ""} aria-label="Select this message">
          <b>${esc(m.name)}</b><span class="muted num">${esc(m.phone)}</span><span class="muted">${esc(m.email)}</span>
          <span class="muted" style="margin-inline-start:auto">${esc(dateTime(m.created_at))}</span></div>
        <div style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.message)}</div>
        <div class="row">${waNumber(m.phone) ? `<a class="btn small" target="_blank" rel="noopener" href="${waLink(m.phone)}">WhatsApp</a>` : ""}
          <label class="row" style="gap:6px"><input type="checkbox" data-msg="${m.id}" ${m.handled ? "checked" : ""}> Replied</label>
          <button class="btn small danger" data-del="${m.id}" style="margin-inline-start:auto">Delete</button></div></div>`).join("")}</div>`
        : `<div class="empty">No messages yet.</div>`);
    $("main").querySelectorAll("[data-msg]").forEach((cb) => (cb.onchange = async () => {
      const { error } = await sb.from("messages").update({ handled: cb.checked }).eq("id", cb.dataset.msg);
      if (error) return toast("Not saved: " + error.message);
      S.messages.find((m) => m.id === cb.dataset.msg).handled = cb.checked;
      render();
    }));
    $("main").querySelectorAll("[data-pick]").forEach((cb) => (cb.onchange = () => {
      cb.checked ? msgPicked.add(cb.dataset.pick) : msgPicked.delete(cb.dataset.pick);
      render();
    }));
    $("main").querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => deleteMessages([b.dataset.del])));
    const allBox = $("msg-all");
    if (allBox) allBox.onchange = () => {
      if (allBox.checked) S.messages.forEach((m) => msgPicked.add(m.id)); else msgPicked.clear();
      render();
    };
    const delPicked = $("msg-del-picked");
    if (delPicked) delPicked.onclick = () => {
      const ids = [...msgPicked];
      if (ids.length && confirm(`Delete ${ids.length} message${ids.length === 1 ? "" : "s"}? You can undo right after.`)) deleteMessages(ids);
    };
  }

  // ===== Setup =====
  function viewSetup() {
    const s = S.settings, crewCar = carById(ensureCar("crewCar"));
    const carOpts = (sel) => `<option value="">None</option>` + S.cars.map((c) => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}${c.active ? "" : " (off)"}</option>`).join("");
    $("main").innerHTML = intro("Setup", "The night's hours, cars and areas. Changes here never delete bookings.") + `
    <div class="panel"><h3>The night</h3>
      <div class="g2 g2-phone">
        <label class="f"><span>Date</span><input type="date" id="s-event_date" value="${s.event_date}"></label>
        <label class="f"><span>Minutes per visit (including driving)</span><input type="number" min="5" id="s-slot_minutes" value="${s.slot_minutes}"></label>
        <label class="f"><span>First visit starts</span><input type="time" id="s-start_time" value="${hhmm(s.start_time)}"></label>
        <label class="f"><span>Last visit ends</span><input type="time" id="s-end_time" value="${hhmm(s.end_time)}"></label>
        <label class="f"><span>Visits each car can do at the same time</span><input type="number" min="0" id="s-default_capacity" value="${s.default_capacity}"></label>
        <label class="f"><span>Stop taking bookings this many hours before</span><input type="number" min="0" id="s-cutoff_hours" value="${s.cutoff_hours}"></label>
        <label class="f"><span>Phone number shown to families</span><input id="s-contact_phone" value="${esc(s.contact_phone)}"></label>
        <label class="f"><span>CliQ alias (leave empty until ready)</span><input id="s-cliq_alias" value="${esc(s.cliq_alias)}"></label>
        <label class="f"><span>Donation note on the booking form</span><input id="s-price_note" value="${esc(s.price_note)}" placeholder="e.g. Suggested donation: 20 JD"></label>
      </div>
      <label class="row"><input type="checkbox" id="s-booking_open" ${s.booking_open ? "checked" : ""}> The booking form is open to families</label>
      <div><button class="btn primary" id="save-settings">Save</button></div>
    </div>
    <div class="panel"><h3>Cars</h3>
      <p class="muted help" style="margin:0">Leave Starts / Ends empty to use the night's hours. Fill them in to give one car different hours, for example to keep Car 3 out until 12:00 AM. Column position sets the order cars appear in, left to right (1 comes first). Untick Running to take a car out and keep its bookings (they show up as "please check" on the Bookings page). Delete is only for a car with no bookings, such as one added by mistake. Each car's driver and phone are set in Crew below.</p>
      <div class="tbl-wrap"><table class="tbl stack setup"><thead><tr><th>Name</th><th>Starts</th><th>Ends</th><th title="Lower numbers appear first in the schedule, lists and exports">Column position</th><th>Running</th><th>Areas it covers</th><th></th></tr></thead><tbody>
      ${S.cars.map((c) => `<tr>
        <td class="st-title" data-label="Name"><input data-car="${c.id}" data-k="name" value="${esc(c.name)}"></td>
        <td style="width:120px" data-label="Starts"><input type="time" data-car="${c.id}" data-k="start_time" value="${hhmm(c.start_time)}" title="Leave empty to use the night's hours"></td>
        <td style="width:120px" data-label="Ends"><input type="time" data-car="${c.id}" data-k="end_time" value="${hhmm(c.end_time)}" title="Leave empty to use the night's hours"></td>
        <td style="width:80px" data-label="Column position"><input type="number" data-car="${c.id}" data-k="sort" value="${c.sort}"></td>
        <td class="st-check" data-label="Running"><input type="checkbox" data-car="${c.id}" data-k="active" ${c.active ? "checked" : ""}></td>
        <td class="muted st-full" data-label="Areas it covers">${esc(S.areas.filter((a) => servesArea(a, c.id)).map((a) => a.name_en).join(", ") || "-")}</td>
        <td class="st-sum">${esc([c.driver || "No driver", c.phone, c.start_time || c.end_time ? `${shortTime(hhmm(c.start_time) || hhmm(s.start_time))} to ${shortTime(hhmm(c.end_time) || hhmm(s.end_time))}` : "", c.active ? "Running" : "Not running"].filter(Boolean).join(" · "))}</td>
        <td class="st-edit"><button class="btn small" data-rowedit>Edit</button></td>
        <td class="st-act"><button class="btn small danger" data-del-car="${c.id}">Delete</button></td></tr>`).join("")}
      </tbody></table></div>
      <div><button class="btn" id="add-car">+ Add a car</button></div>
    </div>
    ${crewCar ? `<div class="panel" id="crew-panel"><h3>Crew</h3>
      <p class="muted" style="margin:0">Each car's driver (name, phone and role) and up to 4 more people: 5 at most. The driver's phone is where Driver packages sends the stops on WhatsApp.</p>
      ${carChips(crewCar.id, "data-crewcar")}
      ${crewForm(crewOf(crewCar.id), crewCar, !!S.crew)}<div><button class="btn primary" id="crew-save">Save ${esc(crewCar.name)}'s crew</button></div>
      ${S.crew ? "" : `<p class="muted" style="margin:0">The other people and roles need a database update: run supabase/santa-crew.sql in Supabase › SQL Editor.</p>`}</div>` : ""}
    <div class="panel"><h3>Areas</h3>
      <p class="muted help" style="margin:0">Families can only book their area's car. Give a busy area a second car to share it: the website then books whichever of the two has more room at that time (if both have the same, the one with fewer visits that night). If they're full at the time they want, they can join the waitlist and the team places them from there. The coordinates are used when a family doesn't drop a pin. Untick Shown to hide an area from the booking form; Delete is only for an area with no bookings.</p>
      <div class="tbl-wrap"><table class="tbl stack setup"><thead><tr><th>Area</th><th>Its car</th><th>Second car</th><th>Lat</th><th>Lng</th><th>Shown</th><th></th></tr></thead><tbody class="fold">
      ${S.areas.map((a) => `<tr>
        <td class="st-title" data-label="Area"><input data-area="${a.id}" data-k="name_en" value="${esc(a.name_en)}"></td>
        <td data-label="Its car"><select data-area="${a.id}" data-k="car_id">${carOpts(a.car_id)}</select></td>
        <td data-label="Second car"><select data-area="${a.id}" data-k="car2_id">${carOpts(a.car2_id)}</select></td>
        <td style="width:110px" data-label="Lat"><input type="number" step="0.0001" data-area="${a.id}" data-k="lat" value="${a.lat ?? ""}"></td>
        <td style="width:110px" data-label="Lng"><input type="number" step="0.0001" data-area="${a.id}" data-k="lng" value="${a.lng ?? ""}"></td>
        <td class="st-check" data-label="Shown"><input type="checkbox" data-area="${a.id}" data-k="active" ${a.active ? "checked" : ""}></td>
        <td class="st-sum">${esc([a.car_id ? carName(a.car_id) : "No car", a.car2_id ? "and " + carName(a.car2_id) : "", a.active ? "Shown" : "Hidden"].filter(Boolean).join(" · ").replace(" · and ", " and "))}</td>
        <td class="st-edit"><button class="btn small" data-rowedit>Edit</button></td>
        <td class="st-act"><button class="btn small danger" data-del-area="${a.id}">Delete</button></td></tr>`).join("")}
      </tbody></table></div>
      ${S.areas.length > 6 ? `<button class="btn small fold-more" data-fold>Show all ${S.areas.length} areas</button>` : ""}
      <div><button class="btn" id="add-area">+ Add an area</button></div>
    </div>
`;

    $("main").querySelectorAll("[data-crewcar]").forEach((el) => (el.onclick = () => { S.crewCar = Number(el.dataset.crewcar); render(); }));
    if ($("crew-save")) $("crew-save").onclick = async () => {
      const { driver, phone, crew } = readCrew($("crew-panel"));
      if (driver !== (crewCar.driver || "") || phone !== (crewCar.phone || "")) {
        const { error } = await sb.from("cars").update({ driver, phone }).eq("id", crewCar.id);
        if (error) return toast("Not saved: " + error.message);
        Object.assign(crewCar, { driver, phone });
      }
      if (S.crew) {
        const row = { car_id: crewCar.id, ...crew };
        const { error } = await sb.from("eve_car_crew").upsert(row);
        if (error) return toast("Not saved: " + error.message);
        S.crew = S.crew.filter((x) => x.car_id !== crewCar.id).concat([row]);
      }
      toast(`Saved ${crewCar.name}'s crew`); render();
    };
    // Phones: each car and area is one short line until Edit; long notes open on tap.
    $("main").querySelectorAll("[data-rowedit]").forEach((el) => (el.onclick = () => {
      const open = el.closest("tr").classList.toggle("open"); el.textContent = open ? "Done" : "Edit";
    }));
    $("main").querySelectorAll("p.help").forEach((el) => (el.onclick = () => el.classList.toggle("open")));
    $("main").querySelectorAll("[data-fold]").forEach((el) => (el.onclick = () => { el.closest(".panel").querySelector(".fold").classList.add("open"); el.remove(); }));
    $("save-settings").onclick = async () => {
      const patch = {};
      for (const k of ["event_date", "start_time", "end_time", "contact_phone", "cliq_alias", "price_note"]) patch[k] = $("s-" + k).value;
      for (const k of ["slot_minutes", "default_capacity", "cutoff_hours"]) patch[k] = Number($("s-" + k).value);
      patch.booking_open = $("s-booking_open").checked;
      if (toMin(patch.end_time) <= toMin(patch.start_time)) return toast("The last visit must end after the first one starts.");
      const { error } = await sb.from("settings").update(patch).eq("id", 1);
      if (error) return toast("Not saved: " + error.message);
      Object.assign(S.settings, patch);
      toast("Settings saved");
      render();
    };
    const cast = (el) => el.type === "checkbox" ? el.checked : el.type === "number" ? (el.value === "" ? null : Number(el.value)) : el.type === "time" ? (el.value || null)
      : el.dataset.k === "car_id" || el.dataset.k === "car2_id" ? (el.value ? Number(el.value) : null) : el.value;
    $("main").querySelectorAll("[data-car]").forEach((el) => (el.onchange = async () => {
      const id = Number(el.dataset.car), v = cast(el);
      const { error } = await sb.from("cars").update({ [el.dataset.k]: v }).eq("id", id);
      if (error) return toast("Not saved: " + error.message);
      carById(id)[el.dataset.k] = v;
      toast("Saved");
      if (el.type === "time") render();
    }));
    $("main").querySelectorAll("[data-area]").forEach((el) => (el.onchange = async () => {
      const id = Number(el.dataset.area), v = cast(el);
      const { error } = await sb.from("areas").update({ [el.dataset.k]: v }).eq("id", id);
      if (error) return toast("Not saved: " + error.message);
      areaById(id)[el.dataset.k] = v;
      toast("Saved");
      if (el.dataset.k === "name_en") { sortAreas(); render(); }
      if (el.dataset.k === "car_id" || el.dataset.k === "car2_id") render();
    }));
    $("add-car").onclick = async () => {
      const n = S.cars.length + 1;
      const { data, error } = await sb.from("cars").insert({ name: `Car ${n}`, sort: n }).select().single();
      if (error) return toast("Not saved: " + error.message);
      S.cars.push(data); render();
    };
    // Delete only what nothing is booked on. Asked of the database, not just
    // this page, in case a family booked since the page loaded.
    const bookedOn = async (col, id) => {
      const q = sb.from("bookings").select("id", { count: "exact", head: true });
      const { count, error } = await (col === "car" ? q.or(`car_id.eq.${id},collected_by.eq.${id}`) : q.eq("area_id", id));
      return error ? { error } : { count: count || 0 };
    };
    const plural = (n) => `${n} booking${n === 1 ? "" : "s"}`;
    $("main").querySelectorAll("[data-del-car]").forEach((el) => (el.onclick = async () => {
      const c = carById(Number(el.dataset.delCar)); if (!c) return;
      const r = await bookedOn("car", c.id);
      if (r.error) return toast("Couldn't check: " + r.error.message);
      if (r.count) return toast(`${c.name} has ${plural(r.count)} (cancelled ones count too). Move them or untick Running instead.`);
      const uses = S.areas.filter((a) => servesArea(a, c.id));
      if (!confirm(`Delete ${c.name}?${uses.length ? `\n\n${uses.map((a) => a.name_en).join(", ")} will have no car until you choose one.` : ""}`)) return;
      const { data: gone, error } = await sb.from("cars").delete().eq("id", c.id).select("id");
      if (error) return toast("Not deleted: " + error.message);
      if (!gone?.length) return toast("Not deleted. Refresh the page and try again.");
      S.cars = S.cars.filter((x) => x.id !== c.id);
      S.overrides = S.overrides.filter((o) => o.car_id !== c.id);
      S.areas.forEach((a) => { if (a.car_id === c.id) a.car_id = null; if (a.car2_id === c.id) a.car2_id = null; });
      toast(uses.length ? `${c.name} deleted. Choose a car for ${uses.map((a) => a.name_en).join(", ")}.` : `${c.name} deleted`);
      render();
    }));
    $("main").querySelectorAll("[data-del-area]").forEach((el) => (el.onclick = async () => {
      const a = areaById(Number(el.dataset.delArea)); if (!a) return;
      const r = await bookedOn("area", a.id);
      if (r.error) return toast("Couldn't check: " + r.error.message);
      if (r.count) return toast(`${a.name_en} has ${plural(r.count)} (cancelled ones count too). Untick Shown to hide it instead.`);
      if (!confirm(`Delete the area ${a.name_en}?`)) return;
      const { data: gone, error } = await sb.from("areas").delete().eq("id", a.id).select("id");
      if (error) return toast("Not deleted: " + error.message);
      if (!gone?.length) return toast("Not deleted. Refresh the page and try again.");
      S.areas = S.areas.filter((x) => x.id !== a.id);
      toast(`${a.name_en} deleted`);
      render();
    }));
    $("add-area").onclick = async () => {
      const { data, error } = await sb.from("areas").insert({ name_en: "New area", name_ar: "", sort: 50 }).select().single();
      if (error) return toast("Not saved: " + error.message);
      S.areas.push(data); sortAreas(); render();
    };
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
  const areaOptions = (sel) => `<option value="">Choose area</option>` + S.areas.filter((a) => a.active || a.id === sel)
    .sort((a, b) => a.name_en === "Other" ? 1 : b.name_en === "Other" ? -1 : a.name_en.localeCompare(b.name_en, "en", { numeric: true }))
    .map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.name_en)}</option>`).join("");

  // Map pin + Google Maps link fields, shared by "Add booking" and the booking drawer.
  const locationFields = (p, b = {}) => `
    <div class="f"><span>Map pin * <span class="muted">(tap the map, drag to adjust)</span></span>
      <div class="mini-map" id="${p}-map"></div>
      <span class="muted" id="${p}-pinstate" style="font-size:13px">${b.lat != null ? "Pin placed." : "No pin yet."}</span></div>
    <label class="f"><span>Google Maps link *</span><input id="${p}-maps" value="${esc(b.maps_link || "")}" placeholder="Paste the link the family sent">
      <span class="muted" id="${p}-mapshint" style="font-size:13px">A link with coordinates places the pin for you.</span></label>`;
  function wireLocation(p, b, areaId, onPin) {
    const a = areaById(areaId);
    const picker = pinPicker($(`${p}-map`), {
      lat: b.lat, lng: b.lng, center: a && a.lat != null ? [a.lat, a.lng] : undefined, zoom: a && a.lat != null ? 14 : 12,
      onChange: (pos) => { $(`${p}-pinstate`).textContent = `Pin placed (${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}).`; onPin && onPin(pos); },
    });
    $(`${p}-maps`).addEventListener("input", () => {
      const v = $(`${p}-maps`).value, c = parseMapsLink(v);
      $(`${p}-maps`).classList.remove("invalid");
      if (c) { picker.set(c.lat, c.lng, true); $(`${p}-mapshint`).textContent = "Pin placed from the link. Check it's on the right house."; }
      else if (isShortMapsLink(v)) $(`${p}-mapshint`).textContent = "Short links can't be read here. Open it on your phone and tap the same spot on the map.";
    });
    return picker;
  }
  const looksLikeMaps = (v) => /google\.[a-z.]+\/maps|maps\.google|goo\.gl|maps\.app/i.test(v) || !!parseMapsLink(v);

  // Quick add (phone bookings): the system picks the car.
  function quickAdd(preset = {}) {
    let picker = null;
    const slotOpts = () => {
      const area = Number($("q-area").value) || null;
      return slots().map((s) => {
        const fits = preset.car ? freeIn(preset.car, s) > 0 : area ? !!pickCar(s, area) : null;
        return `<option value="${s}" ${s === ($("q-slot")?.value || preset.slot) ? "selected" : ""}>${esc(label(s))}${fits == null ? "" : fits ? " · free" : " · full"}</option>`;
      }).join("");
    };
    modal("Add a booking", `
      <p class="muted" style="margin:0">For families who call. Fields with * are required. Their area's car is used if it's free; otherwise you choose another car or the waitlist.</p>
      <div class="g2">
        <label class="f"><span>Family name *</span><input id="q-name" autocomplete="off"></label>
        <label class="f"><span>Mobile *</span><input id="q-phone" inputmode="tel" placeholder="07X XXX XXXX"></label>
        <label class="f"><span>Area *</span><select id="q-area">${areaOptions(null)}</select></label>
        <label class="f"><span>Time *</span><select id="q-slot"></select></label>
      </div>
      ${preset.car ? `<div class="note">This will go on ${esc(carName(preset.car))}.</div>` : ""}
      ${locationFields("q")}
      <label class="f"><span>Building, floor &amp; directions</span><input id="q-address"></label>
      <label class="f"><span>Message for Santa</span><input id="q-gift"></label>
      <label class="f"><span>How will they donate? *</span><select id="q-pay"><option value="">Choose…</option>${Object.entries(PAY).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
      <div id="q-out"></div>`,
      `<button class="btn primary" id="q-save">Add booking</button><button class="btn" id="q-cancel">Cancel</button>`,
      (close) => {
        picker = wireLocation("q", {}, null);
        $("q-slot").innerHTML = slotOpts();
        $("q-area").onchange = () => {
          const a = areaById(Number($("q-area").value));
          if (a && a.lat != null && !picker.get()) picker.view(a.lat, a.lng, 14);
          $("q-slot").innerHTML = slotOpts();
        };
        $("q-cancel").onclick = close;
        $("q-name").focus();
        let saving = false;
        const insert = async (car, slot, status) => {
          if (saving) return;
          saving = true;
          const pos = picker.get();
          const row = {
            name: $("q-name").value.trim(), phone: normPhone($("q-phone").value),
            area_id: Number($("q-area").value), lat: pos.lat, lng: pos.lng, maps_link: $("q-maps").value.trim(),
            address_details: $("q-address").value.trim(), gift_message: $("q-gift").value.trim(),
            payment_method: $("q-pay").value, preferred_time: $("q-slot").value, slot_time: car ? slot : null, car_id: car, status, updated_by: S.me,
          };
          const { data, error } = await sb.from("bookings").insert(row).select().single();
          saving = false;
          if (error) return toast("Not saved: " + error.message);
          S.bookings.push(data);
          close();
          render();
          toast(car ? `Added ${data.name}: ${carName(car)} at ${shortTime(slot)}` : `Added ${data.name} to the waitlist`, async () => {
            const { error } = await sb.from("bookings").delete().eq("id", data.id);
            if (error) { toast("Not undone: " + error.message); return false; }
            S.bookings = S.bookings.filter((x) => x.id !== data.id); render();
          });
        };
        $("q-save").onclick = async () => {
          const bad = [];
          const flag = (id, isBad, msg) => { $(id).classList.toggle("invalid", isBad); if (isBad) bad.push(msg); };
          flag("q-name", $("q-name").value.trim().length < 2, "name");
          flag("q-phone", !normPhone($("q-phone").value), "a valid Jordanian mobile");
          flag("q-area", !$("q-area").value, "area");
          flag("q-slot", !$("q-slot").value, "time");
          flag("q-map", !picker.get(), "map pin");
          flag("q-maps", !looksLikeMaps($("q-maps").value.trim()), "Google Maps link");
          flag("q-pay", !$("q-pay").value, "how they'll donate");
          if (bad.length) return toast("Still needed: " + bad.join(", ") + ".");
          if (saving || !(await freshBookings())) return;
          // Same rule as the website form: one active booking per phone (last 9 digits).
          const tail = normPhone($("q-phone").value).replace(/\D/g, "").slice(-9);
          const same = S.bookings.find((x) => ["new", "confirmed", "waitlist"].includes(x.status) && String(x.phone || "").replace(/\D/g, "").endsWith(tail));
          if (same && !confirm(`${same.name} already has a booking with this mobile number. Add another one anyway?`)) return;
          const slot = $("q-slot").value, pos = picker.get();
          if (preset.car) return okToPlace({ name: "this family" }, preset.car, slot) && insert(preset.car, slot, "new");
          const pick = pickCar(slot, Number($("q-area").value));
          if (pick) return insert(pick.car.id, slot, "new");
          const opts = options({ area_id: Number($("q-area").value), preferred_time: slot, lat: pos.lat, lng: pos.lng }, slot, 3);
          $("q-out").innerHTML = `<div class="note">${esc(shortTime(slot))} is full for that area.</div>
            <div class="menu">${opts.map((o) => `<button class="btn" data-q="${o.car.id}|${o.slot}">Book ${esc(optionText(o))} instead</button>`).join("")}
            <button class="btn" id="q-wait">Put them on the waitlist for ${esc(shortTime(slot))}</button></div>`;
          $("q-out").querySelectorAll("[data-q]").forEach((el) => (el.onclick = () => { const [c, s2] = el.dataset.q.split("|"); insert(Number(c), s2, "new"); }));
          $("q-wait").onclick = () => insert(null, slot, "waitlist");
          $("q-out").scrollIntoView({ behavior: "smooth", block: "nearest" });
        };
      });
  }
  document.querySelectorAll(".js-add").forEach((b) => (b.onclick = () => quickAdd()));

  // Open / close bookings: one tap flips settings.booking_open (the same switch as in Setup).
  // Bookings also close on their own `cutoff_hours` before the first visit (Amman time, UTC+3).
  function cutoffPassed() {
    const s = S.settings;
    const start = new Date(`${s.event_date}T${hhmm(s.start_time)}:00+03:00`);
    return Date.now() >= start.getTime() - (Number(s.cutoff_hours) || 0) * 3600e3;
  }
  function renderGate() {
    const open = !!S.settings.booking_open, late = open && cutoffPassed();
    document.querySelectorAll(".js-gate").forEach((b) => {
      const short = b.classList.contains("js-gate-short");
      b.hidden = false;
      b.classList.toggle("open", open && !late);
      b.classList.toggle("closed", !open || late);
      b.disabled = late;
      b.textContent = late ? (short ? "● Closed" : "● Closed: cutoff passed")
        : open ? (short ? "● Open" : "● Bookings open · Close")
        : (short ? "● Closed" : "● Bookings closed · Open");
      b.title = late ? "The booking cutoff has passed. Change it in Setup to reopen."
        : open ? "Families can book on the website. Tap to stop taking bookings."
        : "Families can't book right now. Tap to start taking bookings again.";
    });
    document.querySelectorAll(".js-gate-hint").forEach((el) => {
      el.hidden = false;
      el.textContent = late ? "The cutoff in Setup has passed, so the form is closed."
        : open ? "Families can book on the website now."
        : "The website shows \u201cBookings are closed\u201d.";
    });
  }
  async function toggleGate() {
    const next = !S.settings.booking_open;
    if (!confirm(next
      ? "Open bookings? Families will be able to book on the website again."
      : "Close bookings? Families will see \u201cBookings are closed\u201d and can't book. Existing bookings are kept.")) return;
    const { error } = await sb.from("settings").update({ booking_open: next }).eq("id", 1);
    if (error) return toast("Not saved: " + error.message);
    S.settings.booking_open = next;
    toast(next ? "Bookings are open" : "Bookings are closed");
    render();
  }
  document.querySelectorAll(".js-gate").forEach((b) => (b.onclick = toggleGate));

  // Booking details drawer.
  async function openBooking(id) {
    const b = bookingById(id);
    if (!b) return;
    const sl = slots();
    const slotOpts = (sel) => `<option value="">No time</option>` + sl.concat(sel && !sl.includes(hhmm(sel)) ? [hhmm(sel)] : [])
      .map((s) => `<option value="${s}" ${hhmm(sel) === s ? "selected" : ""}>${esc(label(s))}</option>`).join("");
    const carOpts = `<option value="">No car</option>` + S.cars.map((c) => `<option value="${c.id}" ${c.id === b.car_id ? "selected" : ""}>${esc(c.name)}${c.active ? "" : " (off)"}</option>`).join("");
    const start = { ...b }; // what the drawer opened with
    // The WhatsApp confirmation: the date, the half-hour window, the booking number, and a request for
    // the location pin if there isn't one. No time yet (waitlist) = a plain WhatsApp chat.
    const eveDate = new Date(S.settings.event_date + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
    const confirmMsg = b.slot_time && ["new", "confirmed"].includes(b.status) ? `Hi ${b.name}! 🎅\n\nThis is the ${cfg.ORG_NAME_EN}. We're happy to confirm Santa's visit on Christmas Eve, ${eveDate}, between ${label(hhmm(b.slot_time)).replace(" to ", " and ")}.\n\nYour booking number: ${b.ref}`
      + (b.lat != null || b.maps_link ? "" : "\n\nPlease send us your location pin here so Santa can find you.") + "\n\nIf anything changes, just reply to this message." : "";
    let status = b.status;

    overlay("drawer", `${esc(b.name)} <span class="muted" style="font-weight:400">· ${esc(b.ref)}</span>`, `
      <div class="row">
        <a class="btn small" href="tel:${esc(b.phone)}">Call ${esc(b.phone)}</a>
        ${waNumber(b.phone) ? `<a class="btn small" target="_blank" rel="noopener" href="${waLink(b.phone, confirmMsg)}">${confirmMsg ? "WhatsApp confirmation" : "WhatsApp"}</a>` : ""}
        ${mapsUrl(b) ? `<a class="btn small" target="_blank" rel="noopener" href="${esc(mapsUrl(b))}">Open map</a>` : ""}
      </div>
      <div class="sec"><h3>Status</h3>
        ${status === "done" ? `<p style="margin:0"><span class="pill done">Visited</span> <span class="muted">To undo it, clear the payment on the Donations page.</span></p>`
          : `<div class="seg" id="d-status">${Object.entries(STATUS).filter(([k]) => k !== "done").map(([k, v]) => `<button type="button" class="${k}" data-st="${k}" aria-pressed="${k === status}">${v}</button>`).join("")}</div>`}
      </div>
      <div class="sec"><h3>Visit</h3>
        <div class="visit-box">
          <div class="g2">
            <label class="f"><span>Car</span><select id="d-car">${carOpts}</select></label>
            <label class="f"><span>Time</span><select id="d-slot">${slotOpts(b.slot_time)}</select></label>
          </div>
          <div class="row"><button class="btn small" id="d-best">Pick the best free place</button><button class="btn small" id="d-move">Move on the schedule</button></div>
          <div id="d-warn"></div>
        </div>
      </div>
      <div class="sec"><h3>Family</h3>
        <div class="g2">
          <label class="f"><span>Name</span><input id="d-name" value="${esc(b.name)}"></label>
          <label class="f"><span>Mobile</span><input id="d-phone" value="${esc(b.phone)}" inputmode="tel"></label>
          <label class="f"><span>Area</span><select id="d-area">${areaOptions(b.area_id)}</select></label>
          <label class="f"><span>Email</span><input id="d-email" value="${esc(b.email)}"></label>
        </div>
        <label class="f"><span>Building, floor &amp; directions</span><input id="d-address" value="${esc(b.address_details)}"></label>
        <label class="f"><span>Message for Santa</span><textarea id="d-gift" rows="2">${esc(b.gift_message)}</textarea></label>
        <label class="f"><span>Family's notes</span><textarea id="d-notes" rows="2">${esc(b.notes)}</textarea></label>
      </div>
      <div class="sec"><h3>Location</h3>${locationFields("d", b)}
        ${b.lat != null ? `<div class="row"><a class="btn small" target="_blank" rel="noopener" href="${esc(navUrl(b))}">Directions in Google Maps</a></div>` : ""}</div>
      <div class="sec" id="d-pay-sec"><h3>Payment</h3>
        <label class="f"><span>They said they'd pay by</span><select id="d-pay">${Object.entries(PAY).map(([k, v]) => `<option value="${k}" ${b.payment_method === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <p class="muted" style="margin:0;font-size:13.5px">${b.status === "cancelled" ? "Cancelled." : b.status === "waitlist" ? "Not paid yet." : paidText(b) && b.status !== "done" ? `Prepaid: <b>${esc(paidText(b))}</b>. Mark them visited on the Donations page on Christmas Eve.` : paidText(b) ? `Paid: <b>${esc(paidText(b))}</b>. To change it, use the Donations page.` : `Not paid yet. Record it on the <button type="button" class="btn link" id="d-paypage">Donations page</button>: that marks the visit Visited.`}</p>
      </div>
      <details class="more"><summary>More: team notes, wanted time, history</summary><div>
        <label class="f"><span>Team notes (families never see this)</span><textarea id="d-admin" rows="2">${esc(b.admin_notes)}</textarea></label>
        <div class="g2">
          <label class="f"><span>Time they asked for</span><select id="d-pref">${slotOpts(b.preferred_time).replace('<option value="">No time</option>', "")}</select></label>
        </div>
        <div class="history" id="d-history"><span class="muted">Loading history…</span></div>
        <div><button class="btn small danger" id="d-delete">Delete this booking for good</button></div>
      </div></details>`,
      `<button class="btn primary" id="d-save">Save changes</button><button class="btn" id="d-cancel">Close</button>`,
      async (close) => {
        $("d-cancel").onclick = close;
        const picker = wireLocation("d", b, b.area_id);
        const warn = () => {
          const car = Number($("d-car").value) || null, slot = $("d-slot").value, w = [];
          if (ACTIVE.includes(status) && car && slot) {
            if (override(car, slot)?.blocked) w.push(`${carName(car)} is blocked at ${shortTime(slot)}.`);
            else if (freeIn(car, slot, b.id) <= 0) w.push(`${carName(car)} already has a visit at ${shortTime(slot)}.`);
          }
          if (ACTIVE.includes(status) && (!car || !slot)) w.push("Choose a car and a time, or set the status to Waitlist.");
          if ($("d-phone").value && !normPhone($("d-phone").value)) w.push("The mobile number doesn't look like a Jordanian number.");
          $("d-warn").innerHTML = w.map((x) => `<div class="note">${esc(x)}</div>`).join("");
        };
        if ($("d-paypage")) $("d-paypage").onclick = () => { close(); payFor(b); };
        $("d-status")?.querySelectorAll("[data-st]").forEach((el) => (el.onclick = () => {
          status = el.dataset.st;
          $("d-status").querySelectorAll("[data-st]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.st === status));
          warn();
        }));
        ["d-car", "d-slot", "d-phone"].forEach((i) => $(i).addEventListener("change", warn));
        warn();
        $("d-best").onclick = () => {
          const probe = { ...b, area_id: Number($("d-area").value) || b.area_id };
          const o = options(probe, $("d-slot").value || hhmm(b.preferred_time), 1)[0];
          if (!o) return toast("No free place anywhere right now.");
          $("d-car").value = o.car.id; $("d-slot").value = o.slot;
          if (!ACTIVE.includes(status)) $("d-status")?.querySelector('[data-st="new"]').click();
          warn();
          toast(`${optionText(o)}. Press Save to keep it.`);
        };
        $("d-move").onclick = () => { close(); S.moving = b.id; S.tab = "schedule"; render(); scrollTo(0, 0); };
        $("d-save").onclick = async () => {
          const patch = {
            status, car_id: Number($("d-car").value) || null, slot_time: $("d-slot").value || null,
            name: $("d-name").value.trim(), phone: normPhone($("d-phone").value) || $("d-phone").value.trim(),
            area_id: Number($("d-area").value) || null, email: $("d-email").value.trim(),
            address_details: $("d-address").value.trim(), gift_message: $("d-gift").value.trim(), notes: $("d-notes").value.trim(),
            payment_method: $("d-pay").value,
            admin_notes: $("d-admin").value.trim(), preferred_time: $("d-pref").value || b.preferred_time, maps_link: $("d-maps").value.trim(),
            lat: picker.get()?.lat ?? null, lng: picker.get()?.lng ?? null,
          };
          if (patch.status === "waitlist") { patch.car_id = null; patch.slot_time = null; }
          if (patch.name.length < 2) return toast("Add the family's name.");
          if (ACTIVE.includes(patch.status) && (!patch.car_id || !patch.slot_time))
            return toast("Choose a car and a time, or set the status to Waitlist.");
          const placeChanged = patch.car_id !== start.car_id || patch.slot_time !== hhmm(start.slot_time) || (ACTIVE.includes(patch.status) && !ACTIVE.includes(start.status));
          if (ACTIVE.includes(patch.status) && placeChanged && !okToPlace(b, patch.car_id, patch.slot_time)) return;
          if (patch.status !== "cancelled") {
            const miss = [];
            if (!normPhone(patch.phone)) miss.push("a valid Jordanian mobile");
            if (!patch.area_id) miss.push("area");
            if (patch.lat == null) { miss.push("map pin"); $("d-map").classList.add("invalid"); }
            if (!looksLikeMaps(patch.maps_link)) { miss.push("Google Maps link"); $("d-maps").classList.add("invalid"); }
            if (miss.length) return toast("Still needed: " + miss.join(", ") + ".");
          }
          // Only send what was changed here, so a teammate's edit made meanwhile isn't overwritten.
          const norm = (k, v) => (k.endsWith("_time") ? hhmm(v) || null : v === "" || v === undefined ? null : v);
          for (const k of Object.keys(patch)) if (norm(k, patch[k]) === norm(k, start[k])) delete patch[k];
          if (!Object.keys(patch).length) return close();
          if (patch.status === "cancelled" && howOf(b) && howOf(b) !== "none"
            && !confirm(`${b.name} prepaid ${paidText(b)}. Cancelled bookings don't count on the Donations page, so this money drops out of the totals. Cancel anyway?`)) return;
          if (await update(b, patch)) close();
        };
        $("d-delete").onclick = async () => {
          if (!confirm(`Delete ${b.name}'s booking for good? To keep a record, set the status to Cancelled instead.`)) return;
          const { error } = await sb.from("bookings").delete().eq("id", b.id);
          if (error) return toast("Not deleted: " + error.message);
          S.bookings = S.bookings.filter((x) => x.id !== b.id);
          close(); render(); toast("Deleted");
        };
        const { data } = await sb.from("booking_history").select("*").eq("booking_id", b.id).order("at", { ascending: false });
        if (!$("d-history")) return;
        const NAMES = { car_id: "car", slot_time: "time", area_id: "area", preferred_time: "wanted time", payment_method: "donation method", amount: "donation", donation_method: "gave by", collected_by: "collected by", admin_notes: "team notes", gift_message: "message for Santa", address_details: "address" };
        const fmt = (k, v) => {
          if (v == null || v === "") return "-";
          if (k === "car_id" || k === "collected_by") return carName(v);
          if (k === "area_id") return areaName(v);
          if (k === "status") return STATUS[v] || v;
          if (k.endsWith("_time")) return shortTime(hhmm(v));
          if (k === "payment_method" || k === "donation_method") return PAY[v] || v;
          return String(v);
        };
        $("d-history").innerHTML = (data || []).filter((r) => !(Object.keys(r.changes).length === 1 && r.changes.paid)).map((r) =>
          `<div><span class="muted">${esc(dateTime(r.at))} · ${esc(r.by_name)}</span><br>${Object.entries(r.changes).filter(([k]) => k !== "paid")
            .map(([k, [a, z]]) => `${esc(NAMES[k] || k.replace(/_/g, " "))}: ${esc(fmt(k, a))} → <b>${esc(fmt(k, z))}</b>`).join("<br>")}</div>`).join("")
          + `<div><span class="muted">${esc(dateTime(b.created_at))} · booked</span></div>`;
      });
  }

  // ---------- Sign in & start ----------
  async function enter() {
    const { data: ok, error } = await sb.rpc("is_admin");
    if (error || !ok) { await sb.auth.signOut(); return showLogin("This login isn't on the team list yet. Ask the owner to add it."); }
    // Who is signed in comes from their own login and the team list; the database stamps changes with it.
    const { data: sess } = await sb.auth.getSession();
    const email = (sess?.session?.user?.email || "").toLowerCase();
    const { data: team } = await sb.from("admins").select("*");
    S.team = team || [];
    const mine = S.team.find((t) => String(t.email).toLowerCase() === email);
    S.me = mine?.name || (email ? email.split("@")[0] : "Team");
    // Only owners see the Activity log (the database also refuses it to everyone else).
    S.isOwner = !!mine?.is_owner;
    document.querySelectorAll('[data-tab="activity"]').forEach((el) => (el.hidden = !S.isOwner));
    document.querySelectorAll(".js-demo").forEach((el) => {
      el.hidden = !S.isOwner;
      el.textContent = Santa.demo ? "■ Exit demo" : "▶ Demo mode";
      el.onclick = toggleDemo;
    });
    window.__santaActor = S.me;
    document.querySelectorAll(".who").forEach((el) => (el.textContent = "Signed in as " + S.me));
    $("login-view").hidden = true;
    $("app").hidden = false;
    if (!(await loadAll())) return;
    render();
    let t;
    sb.channel("bookings-live").on("postgres_changes", { event: "*", schema: "public", table: "bookings" },
      () => { clearTimeout(t); t = setTimeout(reloadBookings, 500); }).subscribe();
    setInterval(async () => {
      const { data } = await sb.from("messages").select("*").order("created_at", { ascending: false });
      // Compare ids and the Replied ticks, so teammates' changes show up too.
      const sig = (list) => list.map((m) => m.id + (m.handled ? "+" : "-")).join();
      if (data && sig(data) !== sig(S.messages)) { S.messages = data; softRender(); }
    }, 60000);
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
    logEvent("signed in", "Signed in");
  });
  // Owners only: switch this tab to the sample night for presentations, and back. Real data is never touched.
  function toggleDemo() {
    try {
      if (Santa.demo) { sessionStorage.removeItem("santa-demo"); sessionStorage.removeItem("santa-demo-session"); }
      else sessionStorage.setItem("santa-demo", "1");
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
  const signOut = () => signOutFully(() => (Santa.demo ? null : logEvent("signed out", "Signed out")));
  document.querySelectorAll(".js-logout").forEach((b) => (b.onclick = signOut));
  // Search every booking from anywhere, the same as December.
  function searchModal() {
    modal("Search", `<input class="search" id="s-q" type="search" placeholder="Name, phone, booking number or area" autocomplete="off"><div class="results" id="s-res"></div>`, "", (close) => {
      const draw = () => {
        const q = $("s-q").value.trim().toLowerCase(), digits = q.replace(/\D/g, "").replace(/^(00962|962)/, "0");
        if (!q) { $("s-res").innerHTML = `<p class="muted" style="margin:0">Type to search every Christmas Eve booking.</p>`; return; }
        const hits = S.bookings.filter((b) => [b.ref, b.name, b.phone, areaName(b.area_id), b.notes].join(" ").toLowerCase().includes(q)
          || (digits.length >= 3 && String(b.phone).replace(/\D/g, "").replace(/^962/, "0").includes(digits)))
          .sort((a, b) => (a.car_id || 99) - (b.car_id || 99) || toMin(hhmm(a.slot_time) || "23:59") - toMin(hhmm(b.slot_time) || "23:59")).slice(0, 60);
        $("s-res").innerHTML = hits.map((b) => `<button class="result" data-r="${b.id}"><b>${esc(b.name)}</b><span class="pill ${b.status}">${STATUS[b.status]}</span>
          <span class="meta">${b.slot_time ? `${esc(shortTime(hhmm(b.slot_time)))} · ${esc(carName(b.car_id))}` : "No time"} · ${esc(areaName(b.area_id))} · ${esc(b.phone)} · ${esc(b.ref)}</span></button>`).join("")
          || `<p class="muted" style="margin:0">Nothing matches.</p>`;
        $("s-res").querySelectorAll("[data-r]").forEach((x) => (x.onclick = () => { close(); openBooking(x.dataset.r); }));
      };
      $("s-q").oninput = draw;
      draw();
      $("s-q").focus();
    });
  }
  document.querySelectorAll(".js-find").forEach((b) => (b.onclick = searchModal));
  document.querySelectorAll(".js-xls").forEach((b) => (b.onclick = exportXls));
  // Phone: the "More" tab opens the remaining sections.
  document.querySelector("[data-more]").onclick = () => modal("More", `<div class="menu">
      <button class="btn" data-m="routes">Route map</button><button class="btn" data-m="letters">Christmas letter</button><button class="btn" data-m="print">Driver packages</button><button class="btn" data-m="reports">Reports</button>
      <button class="btn" data-m="messages">Messages${S.messages.filter((m) => !m.handled).length ? ` (${S.messages.filter((m) => !m.handled).length} new)` : ""}</button>
      <button class="btn js-xls2">Excel export</button>
      <button class="btn" data-m="setup">Setup</button>${S.isOwner ? `<button class="btn" data-m="activity">Activity log</button><button class="btn js-demo2">${Santa.demo ? "■ Exit demo" : "▶ Demo mode"}</button>` : ""}<button class="btn danger js-out2">Sign out</button></div>`, "", (close) => {
    document.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => { close(); S.tab = b.dataset.m; render(); scrollTo(0, 0); }));
    document.querySelector(".js-xls2").onclick = () => { close(); exportXls(); };
    document.querySelector(".js-out2").onclick = signOut;
    if (document.querySelector(".js-demo2")) document.querySelector(".js-demo2").onclick = toggleDemo;
  });
  document.querySelectorAll(".tab[data-tab]").forEach((t) => (t.onclick = () => { S.tab = t.dataset.tab; render(); scrollTo(0, 0); }));

  sb.auth.getSession().then(({ data }) => (data.session ? enter() : showLogin()));
})();
