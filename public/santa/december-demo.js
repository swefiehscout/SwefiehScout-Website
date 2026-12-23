// DEMO MODE for Santa in December (/christmas/december and december-admin.html).
// Used when:
//   * the page is opened on this computer (localhost), to preview before the database exists
//     (add ?live=1 to the address to use the real database instead; it stays on until ?demo=1), or
//   * an owner presses "Demo mode" on the December admin page (for presentations).
// Imitates the Supabase calls the two pages make, storing a sample December in this browser
// (localStorage). Real data is never touched, and any password works.
(function () {
  const KEY = "santa-dec-demo-v16";
  // On this computer: ?live=1 switches to the real database and stays that way (also after moving between
  // pages) until ?demo=1 switches back to the sample data.
  let live = false;
  try {
    if (/[?&]live=1/.test(location.search)) localStorage.setItem("santa-dec-live", "1");
    if (/[?&]demo=1/.test(location.search)) localStorage.removeItem("santa-dec-live");
    live = localStorage.getItem("santa-dec-live") === "1";
  } catch (e) { live = /[?&]live=1/.test(location.search); }
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.|10\.)/.test(location.hostname) && !live;
  let asked = false;
  try { asked = /december-admin/.test(location.pathname) && sessionStorage.getItem("santa-dec-demo") === "1"; } catch (e) {}

  const AREAS = ["1st Circle", "2nd Circle", "3rd Circle", "4th Circle", "5th Circle", "6th Circle", "7th Circle", "8th Circle",
    "Abdali", "Abdoun", "Airport Road", "Al Bnayat", "Al Madina St", "Bayader Wadi Al Seer", "Dabouq", "Dahiyat Al Ameer Rashed",
    "Dahiyat Al Rasheed", "Dahiyet Al Hussein", "Deir Ghbar", "Downtown / Al Balad", "Dwar Al Nahda", "Gardens", "Jabal Al Hussein",
    "Jabal Al Webdeh", "Jabal Amman", "Jandaweel", "Jubeiha", "Khalda", "Kilo", "Korsi", "Marj Al Hamam", "Mecca St",
    "Dahiyet Al Nakheel", "Naour", "Rabieh", "Shmeisani", "Swefieh", "Thuhair", "Tla' Al Ali", "Um Al Kondom", "Um Al Sumaq",
    "Um Uthaina", "University St", "Wadi Al Seer", "Yasmeen", "Other"];
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
  const now = () => new Date().toISOString();
  const todayJo = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Amman" });
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const diffDays = (a, b) => Math.round((new Date(a + "T12:00:00Z") - new Date(b + "T12:00:00Z")) / 864e5);

  // ---------- A sample December ----------
  function fresh() {
    const today = todayJo();
    const year = Number(today.slice(5, 7)) === 12 ? Number(today.slice(0, 4)) : 2026;
    const D = (n) => `${year}-12-${String(n).padStart(2, "0")}`;
    const db = {
      dec_settings: [{ id: 1, season_year: year, start_time: "16:00:00", end_time: "21:00:00", slot_minutes: 30, default_capacity: 1, cutoff_days: 3, requests_open: true, contact_phone: "0796441145" }],
      dec_days: [], dec_cars: [], dec_day_cars: [], dec_day_areas: [], dec_expenses: [], dec_slot_overrides: [], dec_visits: [], dec_visit_history: [], dec_activity_log: [],
      dec_areas: AREAS.map((n, i) => ({ id: i + 1, name_en: n, active: true, sort: n === "Other" ? 99 : /Circle/.test(n) ? parseInt(n) : 10 })),
      admins: [{ email: "owner@santa.team", name: "Owner (demo)", is_owner: true }, { email: "sara@santa.team", name: "Sara (demo)", is_owner: false }],
      seq: 1001, logSeq: 1, carSeq: 1,
    };
    let seed = 12;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const area = (n) => db.dec_areas.find((a) => a.name_en === n).id;
    const FAM = ["Haddad", "Khoury", "Nasr", "Saba", "Matar", "Hanna", "Farah", "Azar", "Salameh", "Kawar", "Twal", "Halaseh", "Akroush",
      "Sawalha", "Bandak", "Qaqish", "Shaheen", "Daoud", "Abu Jaber", "Malhas", "Hijazin", "Mdanat", "Ammari", "Nimri", "Hamarneh", "Sunna",
      "Dababneh", "Rizk", "Asfour", "Atallah", "Bisharat", "Shomali", "Sweis", "Gharib"];
    const KIDS = ["Yara", "Elias", "Lea", "Karim", "Tala", "Jad", "Maria", "George", "Sama", "Adam", "Celine", "Issa", "Rita", "Majd"];
    const ADDR = ["Building 12, 2nd floor", "Villa next to the pharmacy", "Ground floor, green door", "Building 7, apt 4", "Behind the church, white villa", ""];
    const HOME_NOTES = ["", "", "Two children, %k (5) and %k2 (3). Gifts are with the doorman.", "%k is shy, please be gentle", "Ring twice, the bell is quiet", "Grandparents visiting, 7 kids in total"];
    const TIMES = ["16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30"];
    let f = 0, ph = 0;
    const fam = () => FAM[f++ % FAM.length] + " family";
    const phone = () => "079" + String(2000000 + (ph++) * 7919).slice(-7);
    const ago = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();
    const used = {};
    let c1 = null;
    const add = (v) => {
      const kid = pick(KIDS);
      let time = v.time;
      if (!time) { const key = v.day + (v.car || 0); used[key] = used[key] || new Set(); const free = TIMES.filter((t) => !used[key].has(t)); time = pick(free.length ? free : TIMES); }
      (used[v.day + (v.car || 0)] = used[v.day + (v.car || 0)] || new Set()).add(time);
      const row = {
        id: uuid(), ref: "D" + db.seq++, created_at: ago(v.sentAgo ?? 6, rnd() * 10), updated_at: ago(1), updated_by: v.status === "new" ? "Website" : pick(["Sara (demo)", "Owner (demo)"]),
        day: v.day, preferred_time: (v.asked || time) + ":00", visit_time: time + ":00", until_time: v.until ? v.until + ":00" : null, car_id: v.car || c1,
        status: v.status, kind: v.kind || "home", name: v.name || fam(), phone: phone(), area_id: area(v.area || pick(["Swefieh", "Abdoun", "Khalda", "Dabouq", "Shmeisani", "Jubeiha", "Um Uthaina", "Rabieh"])),
        maps_link: v.noMap ? "" : "https://maps.app.goo.gl/demo" + db.seq, address_details: v.addr ?? pick(ADDR),
        pay_plan: v.kind === "event" ? "transfer" : pick(["cash", "cash", "cliq", "transfer"]),
        pay_method: v.status === "done" ? (v.kind === "event" ? "transfer" : pick(["cash", "cash", "cash", "cliq", "none"])) : v.status === "cancelled" ? "none" : null,
        amount: null,
        notes: v.notes ?? pick(HOME_NOTES).replace("%k2", pick(KIDS.filter((k) => k !== kid))).replace("%k", kid), team_notes: v.team || "", reminded_at: v.reminded || null,
      };
      if (row.pay_method && row.pay_method !== "none") row.amount = row.kind === "event" ? 150 : pick([15, 20, 20, 25, 30]);
      db.dec_visits.push(row);
      return row;
    };
    // December's cars. Every day runs Car 1; Cars 2 and 3 are added on busy days (in that day's settings).
    const car = (name, sort) => { const c = { id: db.carSeq++, name, sort }; db.dec_cars.push(c); return c.id; };
    c1 = car("Car 1", 1);
    const c2 = car("Car 2", 2);
    const c3 = car("Car 3", 3);
    const dayCar = (day, car_id, driver = "", phone = "", start_time = null, end_time = null) => db.dec_day_cars.push({ day, car_id, driver, phone, start_time, end_time });
    // The 12th: a driver set for Car 1 that day.
    dayCar(D(12), c1, "Fadi", "0790000109");
    // The 28th only takes a few western areas.
    for (const n of ["Abdoun", "Dabouq", "Khalda", "Swefieh"]) { const a = db.dec_areas.find((x) => x.name_en === n); if (a) db.dec_day_areas.push({ day: D(28), area_id: a.id }); }

    // Expenses (one total per day and car) on a few days.
    db.dec_expenses.push({ day: D(2), car_id: c1, amount: 15 }, { day: D(5), car_id: c1, amount: 20 }, { day: D(23), car_id: c1, amount: 25 }, { day: D(23), car_id: c2, amount: 25 });
    // Christmas Day: the team is off.
    db.dec_days.push({ day: D(25), open: false });

    for (let n = 1; n <= 31; n++) {
      if (n === 24 || n === 25 || n === 23 || n === 19) continue;
      const day = D(n), rel = diffDays(day, today);
      if (rel < 0) {
        const k = 1 + Math.floor(rnd() * 2);
        for (let i = 0; i < k; i++) add({ day, status: i === 1 && n === 2 ? "cancelled" : "done", sentAgo: -rel + 4 });
        // A past day still marked To call, so "Please check" has something to show.
        if (n === 4) add({ day, status: "new", time: "20:30", sentAgo: 3, team: "Never answered. Call again or cancel." });
      } else if (n === 18) {
        add({ day, status: "confirmed", kind: "event", name: "Zain staff Christmas party", area: "Abdali", time: "18:00", until: "20:00",
          notes: "Company party, about 60 children, Santa for 2 hours. Gifts are ready at reception.", addr: "Zain HQ, ground floor hall", team: "Agreed by phone with Rana from HR." });
        add({ day, status: "confirmed", time: "17:00" });
      } else if (n === 20) {
        add({ day, status: "new", kind: "event", name: "Ahliyyah School kindergarten", area: "Jabal Amman", time: "16:30",
          notes: "School Christmas party, 45 children, Santa for 1 hour", addr: "Main gate on Rainbow St" });
        add({ day, status: "confirmed", time: "18:30" });
      } else if (n === 21) {
        // A short day that is full.
        dayCar(day, c1, "Elias", "0790000101", "17:00:00", "19:00:00");
        ["17:00", "17:30", "18:00", "18:30"].forEach((t, i) => add({ day, status: i < 3 ? "confirmed" : "new", time: t }));
      } else if (n === 22) {
        // A short day with one place left.
        dayCar(day, c1, "Elias", "0790000101", "17:00:00", "19:00:00");
        ["17:00", "18:00", "18:30"].forEach((t) => add({ day, status: "confirmed", time: t }));
      } else {
        const k = Math.floor(rnd() * 3);
        for (let i = 0; i < k; i++) {
          const st = rel < 3 ? "confirmed" : rnd() < 0.55 ? "confirmed" : "new";
          add({ day, status: st, noMap: rnd() < 0.12, sentAgo: 1 + Math.floor(rnd() * 6) });
        }
      }
    }

    // The 23rd: three cars running, with their drivers; Car 3 only works part of the evening.
    const d23 = D(23);
    dayCar(d23, c1, "Elias", "0790000101", "15:00:00", "22:00:00");
    dayCar(d23, c2, "Rami", "0790000102", "15:00:00", "22:00:00");
    dayCar(d23, c3, "Nadia", "0790000103", "17:00:00", "21:30:00");
    [["Swefieh", "16:00", c1], ["Abdoun", "17:00", c1], ["Deir Ghbar", "18:00", c1], ["Swefieh", "19:30", c1],
     ["Khalda", "16:30", c2], ["Dabouq", "17:30", c2], ["Um Al Sumaq", "21:00", c2, "19:30"],
     ["Jubeiha", "17:00", c3], ["Tla' Al Ali", "18:30", c3]]
      .forEach(([a, t, c, asked]) => add({ day: d23, status: "confirmed", area: a, time: t, car: c, asked }));
    add({ day: d23, status: "confirmed", kind: "event", name: "Orthodox Club families night", area: "Um Uthaina", time: "19:00", until: "20:30", car: c2,
      notes: "Club party, about 40 children, Santa for 1 hour and a half" });
    add({ day: d23, status: "confirmed", area: "Shmeisani", time: "18:00", car: c3, noMap: true, team: "Booked by phone, waiting for their location." });
    add({ day: d23, status: "new", area: "Gardens", time: "20:30", car: c2 });
    add({ day: d23, status: "new", area: "Rabieh", time: "20:30", car: c1 });
    // The 19th: two cars; Car 1 takes two families at 18:00 (2 places there).
    const d19 = D(19);
    dayCar(d19, c1, "Elias", "0790000101"); dayCar(d19, c2, "Rami", "0790000102");
    db.dec_slot_overrides.push({ day: d19, car_key: c1, slot_time: "18:00:00", capacity: 2, blocked: false });
    [["Swefieh", "17:00", c1, "confirmed"], ["Abdoun", "18:00", c1, "confirmed"], ["Deir Ghbar", "18:00", c1, "confirmed"], ["Rabieh", "19:30", c1, "new"],
     ["Khalda", "17:00", c2, "confirmed"], ["Dabouq", "18:30", c2, "confirmed"], ["Gardens", "19:00", c2, "new"], ["Um Uthaina", "20:00", c2, "cancelled"]]
      .forEach(([a, t, c, st]) => add({ day: d19, status: st, area: a, time: t, car: c }));

    // A blocked spot on the 23rd (Car 3 has a break).
    db.dec_slot_overrides.push({ day: d23, car_key: c3, slot_time: "19:00:00", capacity: null, blocked: true });

    db.dec_visits.slice(0, 10).forEach((v, i) => db.dec_activity_log.push({ id: db.logSeq++, at: ago(i * 0.4, 1), actor: v.updated_by,
      action: v.updated_by === "Website" ? "created" : "changed", entity: "december visit", entity_id: v.id, label: `${v.ref} · ${v.name}`,
      changes: v.updated_by === "Website" ? { day: v.day, phone: v.phone } : { status: ["new", v.status] } }));
    return db;
  }

  let db;
  const load = () => { try { db = JSON.parse(localStorage.getItem(KEY)) || db || fresh(); } catch (e) { db = db || fresh(); } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
  load(); save();

  const actor = () => window.__santaActor || "Website";

  // ---------- The public functions, same rules as the database ----------
  const T = window.SantaDecTiming(() => ({ settings: db.dec_settings[0], days: db.dec_days, cars: db.dec_cars, 
    dayCars: db.dec_day_cars, overrides: db.dec_slot_overrides, visits: db.dec_visits }));
  const isOpenDay = (day) => (db.dec_days.find((r) => r.day === day) || {}).open ?? true;
  const dayAreaIds = (day) => (db.dec_day_areas || []).filter((r) => r.day === day).map((r) => r.area_id).sort((a, b) => a - b);
  const takes = (day, area) => { const l = dayAreaIds(day); return !l.length || l.includes(Number(area)); };
  function publicConfig() {
    const s = db.dec_settings[0], today = todayJo(), days = [];
    for (let n = 1; n <= 31; n++) {
      const day = `${s.season_year}-12-${String(n).padStart(2, "0")}`;
      let state = n === 24 ? "eve" : day < today ? "past" : !isOpenDay(day) ? "closed" : diffDays(day, today) < s.cutoff_days ? "call" : null;
      if (!state) { const f = T.dayTotals(day).free; state = f === 0 ? "full" : f <= 2 ? "few" : "open"; }
      const ids = dayAreaIds(day);
      days.push({ day, areas: ids.length ? ids : null, state });
    }
    return { year: s.season_year, open: s.requests_open, contact_phone: s.contact_phone, cutoff_days: s.cutoff_days, slot_minutes: s.slot_minutes, today,
      areas: db.dec_areas.filter((a) => a.active).sort((a, b) => (a.name_en === "Other") - (b.name_en === "Other") || a.name_en.localeCompare(b.name_en, "en", { numeric: true })).map((a) => ({ id: a.id, en: a.name_en })), days };
  }
  const publicSlots = (p) => T.slotList(p.p_day).map((m) => ({ slot: T.hm(m), available: takes(p.p_day, p.p_area) && T.homeLane(p.p_day, m, p.p_area) != null }));
  function publicBook(p) {
    const s = db.dec_settings[0], no = (reason, extra) => ({ ok: false, reason, ...extra });
    if (!s.requests_open) return no("closed");
    const day = String(p.p_day || ""), n = Number(day.slice(8, 10));
    if (!/^\d{4}-12-\d\d$/.test(day) || Number(day.slice(0, 4)) !== s.season_year || n < 1 || n > 31 || n === 24) return no("day");
    if (diffDays(day, todayJo()) < s.cutoff_days) return no("call");
    if (!isOpenDay(day)) return no("day_closed");
    if (String(p.p_name || "").trim().length < 2) return no("name");
    if (!/^(\+?962|0)?7[789]\d{7}$/.test(String(p.p_phone || "").replace(/[^\d+]/g, ""))) return no("phone");
    if (!["home", "event"].includes(p.p_kind)) return no("kind");
    if (!db.dec_areas.some((a) => a.id === p.p_area && a.active)) return no("area");
    if (!takes(day, p.p_area)) return no("area_day");
    if (!/(google\.[a-z.]+\/maps|maps\.google|goo\.gl|maps\.app)/i.test(String(p.p_maps_link || ""))) return no("maps");
    const m = T.min(p.p_slot || "x");
    if (!T.slotList(day).includes(m)) return no("slot");
    if (!["cash", "cliq", "transfer"].includes(p.p_pay)) return no("pay");
    const tail = String(p.p_phone).replace(/\D/g, "").slice(-9);
    if (db.dec_visits.some((v) => v.day === day && ["new", "confirmed"].includes(v.status) && v.phone.replace(/\D/g, "").endsWith(tail))) return no("duplicate");
    const key = T.homeLane(day, m, p.p_area);
    if (key == null) {
      const sugg = T.slotList(day).filter((x) => T.homeLane(day, x, p.p_area) != null).sort((a, b) => Math.abs(a - m) - Math.abs(b - m) || a - b).slice(0, 3).map(T.hm);
      return no("full", { suggestions: sugg });
    }
    const row = { day, preferred_time: T.hm(m) + ":00", visit_time: T.hm(m) + ":00", car_id: T.carFor(day, key), kind: p.p_kind, name: String(p.p_name).trim(), phone: String(p.p_phone),
      area_id: p.p_area, maps_link: String(p.p_maps_link).trim(), address_details: String(p.p_address || "").trim(), notes: String(p.p_notes || "").trim(), pay_plan: p.p_pay };
    const saved = insertVisit(row, "Website");
    return { ok: true, ref: saved.ref, day, time: T.hm(m) };
  }

  // ---------- Inserts / history / activity, as the database triggers do ----------
  const ENT = { dec_visits: "december visit", dec_days: "december day", dec_cars: "december car", dec_areas: "december area", dec_day_cars: "december day car", dec_day_areas: "december day area", dec_expenses: "december expense", dec_car_crew: "december car crew", dec_slot_overrides: "december time slot", dec_settings: "december settings" };
  const longDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const shortDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" });
  function label(table, r) {
    if (table === "dec_visits") return `${r.ref} · ${r.name}`;
    if (table === "dec_days") return longDay(r.day);
    if (table === "dec_cars") return r.name;
    if (table === "dec_day_cars") return `${(db.dec_cars.find((c) => c.id === r.car_id) || {}).name || "Car"} on ${shortDay(r.day)}`;
    if (table === "dec_day_areas") return `${(db.dec_areas.find((a) => a.id === r.area_id) || {}).name_en || "Area"} on ${shortDay(r.day)}`;
    if (table === "dec_car_crew") return `${(db.dec_cars.find((c) => c.id === r.car_id) || {}).name || "Car"} on ${shortDay(r.day)}`;
    if (table === "dec_expenses") return `${(db.dec_cars.find((c) => c.id === r.car_id) || {}).name || "Car"} on ${shortDay(r.day)}`;
    if (table === "dec_slot_overrides") return `${shortDay(r.day)} ${String(r.slot_time).slice(0, 5)}`;
    if (table === "dec_areas") return r.name_en;
    return "December settings";
  }
  function log(table, action, r, changes, who) {
    if (!ENT[table]) return;
    db.dec_activity_log.unshift({ id: db.logSeq++, at: now(), actor: who || actor(), action, entity: ENT[table], entity_id: String(r.id ?? r.day ?? r.car_id), label: label(table, r), changes });
  }
  function insertVisit(p, who) {
    const r = { id: uuid(), ref: "D" + db.seq++, created_at: now(), updated_at: now(), updated_by: who || actor(),
      preferred_time: null, visit_time: null, until_time: null, car_id: null, status: "new", kind: "home", area_id: null,
      maps_link: "", address_details: "", notes: "", team_notes: "", reminded_at: null, ...p };
    r.updated_by = who || actor();
    db.dec_visits.push(r);
    log("dec_visits", "created", r, r, who);
    return r;
  }
  const diff = (a, b) => {
    const c = {};
    for (const k of Object.keys(b)) if (!["updated_at", "updated_by"].includes(k) && JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) c[k] = [a[k] ?? null, b[k] ?? null];
    return c;
  };

  // ---------- Minimal query builder ----------
  const PK = { dec_days: ["day"], dec_settings: ["id"], dec_day_cars: ["day", "car_id"], dec_day_areas: ["day", "area_id"], dec_expenses: ["day", "car_id"], dec_car_crew: ["day", "car_id"], dec_slot_overrides: ["day", "car_key", "slot_time"] };
  const same = (k, a, b) => k === "slot_time" ? String(a).slice(0, 5) === String(b).slice(0, 5) : String(a) === String(b);
  function from(table) {
    const q = { filters: [], ins: [], likes: [], order: [], op: "select", payload: null, single: false, limit: null, lt: null, head: false };
    const match = (r) => q.filters.every(([c, v]) => same(c, r[c], v))
      && q.ins.every(([c, vs]) => vs.some((v) => String(r[c]) === String(v)))
      && q.likes.every(([c, pat]) => new RegExp("^" + pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*") + "$").test(String(r[c] ?? "")));
    const run = () => {
      load();
      if (!db[table]) db[table] = [];
      let rows = db[table], out;
      if (q.op === "select") out = rows.filter(match);
      else if (q.op === "update") {
        out = rows.filter(match);
        out.forEach((r) => {
          const before = { ...r };
          Object.assign(r, q.payload);
          if (table === "dec_visits") {
            r.updated_at = now(); r.updated_by = actor();
            const c = diff(before, r);
            if (Object.keys(c).length) db.dec_visit_history.push({ id: Date.now() + Math.random(), visit_id: r.id, at: now(), by_name: actor(), changes: c });
          }
          const c = diff(before, r);
          if (Object.keys(c).length) log(table, "changed", r, c);
        });
      } else if (q.op === "insert") {
        const list = Array.isArray(q.payload) ? q.payload : [q.payload];
        out = list.map((p) => {
          if (table === "dec_visits") return insertVisit(p);
          const r = { ...p };
          if (table === "dec_cars") Object.assign(r, { id: db.carSeq++, sort: 0, ...p });
          if (table === "dec_day_cars") { Object.assign(r, { driver: "", phone: "", start_time: null, end_time: null, ...p }); rows.push(r); log(table, "created", r, r); return r; }
          if (table === "dec_areas") Object.assign(r, { id: Math.max(0, ...db.dec_areas.map((a) => a.id)) + 1, active: true, sort: 10, ...p });
          if (table === "dec_activity_log") { Object.assign(r, { id: db.logSeq++, at: now(), actor: actor() }); rows.unshift(r); return r; }
          rows.push(r);
          log(table, "created", r, r);
          return r;
        });
      } else if (q.op === "upsert") {
        out = (Array.isArray(q.payload) ? q.payload : [q.payload]).map((p) => {
          const cur = rows.find((r) => PK[table].every((k) => same(k, r[k], p[k])));
          if (cur) { const before = { ...cur }; Object.assign(cur, p); const c = diff(before, cur); if (Object.keys(c).length) log(table, "changed", cur, c); return cur; }
          const r = table === "dec_days" ? { open: true, ...p } : table === "dec_slot_overrides" ? { capacity: null, blocked: false, ...p } : { ...p };
          rows.push(r); log(table, "created", r, r); return r;
        });
      } else if (q.op === "delete") {
        out = rows.filter(match);
        db[table] = rows.filter((r) => !match(r));
        const ids = out.map((r) => r.id);
        if (table === "dec_cars") { db.dec_visits.forEach((v) => { if (ids.includes(v.car_id)) v.car_id = null; });
          db.dec_day_cars = db.dec_day_cars.filter((r) => !ids.includes(r.car_id));
          db.dec_expenses = (db.dec_expenses || []).filter((r) => !ids.includes(r.car_id));
          db.dec_car_crew = (db.dec_car_crew || []).filter((r) => !ids.includes(r.car_id)); }
        if (table === "dec_areas") { db.dec_visits.forEach((v) => { if (ids.includes(v.area_id)) v.area_id = null; }); db.dec_day_areas = (db.dec_day_areas || []).filter((r) => !ids.includes(r.area_id)); }
        if (table === "dec_visits") db.dec_visit_history = db.dec_visit_history.filter((h) => !ids.includes(h.visit_id));
        out.forEach((r) => log(table, "deleted", r, r));
      }
      if (q.op !== "select") save();
      for (const [c, asc] of q.order.slice().reverse()) out = out.slice().sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
      if (q.lt) out = out.filter((r) => r[q.lt[0]] < q.lt[1]);
      if (q.limit) out = out.slice(0, q.limit);
      out = JSON.parse(JSON.stringify(out));
      if (q.head) return { data: null, count: out.length, error: null };
      return { data: q.single ? out[0] ?? null : out, error: null };
    };
    const b = {
      select(_c, o) { if (o?.head) q.head = true; return b; },
      order(c, o) { q.order.push([c, o?.ascending !== false]); return b; },
      eq(c, v) { q.filters.push([c, v]); return b; },
      in(c, vs) { q.ins.push([c, vs]); return b; },
      like(c, p) { q.likes.push([c, p]); return b; },
      lt(c, v) { q.lt = [c, v]; return b; },
      limit(n) { q.limit = n; return b; },
      single() { q.single = true; return b; },
      update(p) { q.op = "update"; q.payload = p; return b; },
      insert(p) { q.op = "insert"; q.payload = p; return b; },
      upsert(p) { q.op = "upsert"; q.payload = p; return b; },
      delete() { q.op = "delete"; return b; },
      then(res, rej) { return Promise.resolve().then(run).then(res, rej); },
    };
    return b;
  }

  // ---------- Sign in ----------
  let session = null;
  try {
    if ((local || asked) && !sessionStorage.getItem("santa-dec-demo-session") && sessionStorage.getItem("santa-dec-demo-out") !== "1")
      sessionStorage.setItem("santa-dec-demo-session", "owner@santa.team");
    const em = sessionStorage.getItem("santa-dec-demo-session");
    session = em ? { user: { email: em } } : null;
  } catch (e) {}

  const RPC = {
    is_admin: () => true,
    dec_public_config: () => publicConfig(),
    dec_public_slots: (p) => publicSlots(p),
    dec_public_book: (p) => publicBook(p),
  };
  window.SantaDecDemo = {
    on: local || asked,
    local,
    createClient() {
      return {
        rpc: async (name, params) => {
          await new Promise((r) => setTimeout(r, 150));
          load();
          if (!RPC[name]) return { data: null, error: { message: "unknown function " + name } };
          const data = RPC[name](params || {});
          if (name === "is_admin") return { data, error: null };
          save();
          return { data, error: null };
        },
        from: (t) => from(t),
        auth: {
          getSession: async () => ({ data: { session } }),
          signInWithPassword: async ({ email }) => {
            session = { user: { email } };
            try { sessionStorage.setItem("santa-dec-demo-session", email); sessionStorage.removeItem("santa-dec-demo-out"); } catch (e) {}
            return { error: null };
          },
          signOut: async () => {
            session = null;
            try { sessionStorage.removeItem("santa-dec-demo-session"); sessionStorage.setItem("santa-dec-demo-out", "1"); } catch (e) {}
            return { error: null };
          },
        },
        channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
      };
    },
    reset() { localStorage.removeItem(KEY); location.reload(); },
  };
})();
