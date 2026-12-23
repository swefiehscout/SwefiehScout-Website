// DEMO MODE: loaded by the admin page only. It is used when an owner presses "Demo mode"
// (for presentations), or if config.js ever has the placeholder Supabase URL again.
// Imitates the Supabase calls the admin page makes, storing a sample night in this browser
// (localStorage). Real data is never touched, and any password works in demo mode.
(function () {
  const KEY = "santa-demo-db-v13";
  const AREAS = [
    ["1st Circle", "", 6, 31.9515, 35.9239],
    ["2nd Circle", "", 6, 31.954, 35.918],
    ["3rd Circle", "", 6, 31.9563, 35.9106],
    ["4th Circle", "", 2, 31.958, 35.902],
    ["5th Circle", "", 2, 31.961, 35.8935],
    ["6th Circle", "", 2, 31.966, 35.884],
    ["7th Circle", "", 5, 31.969, 35.874],
    ["8th Circle", "", 5, 31.972, 35.858],
    ["Abdali", "", 6, 31.964, 35.91],
    ["Abdoun", "", 1, 31.943, 35.889],
    ["Airport Road", "", 3, 31.9, 35.9],
    ["Al Bnayat", "", 3, 31.899, 35.864],
    ["Al Madina St", "", 7, 31.99, 35.865],
    ["Bayader Wadi Al Seer", "", 8, 31.953, 35.835],
    ["Dabouq", "", 4, 31.99, 35.81],
    ["Dahiyat Al Ameer Rashed", "", 5, 31.996, 35.862],
    ["Dahiyat Al Rasheed", "", 7, 32.012, 35.862],
    ["Dahiyet Al Hussein", "", 1, 31.972, 35.886],
    ["Deir Ghbar", "", 1, 31.953, 35.858],
    ["Downtown / Al Balad", "", 6, 31.952, 35.934],
    ["Dwar Al Nahda", "", 8, 31.952, 35.825],
    ["Gardens", "", 7, 31.989, 35.877],
    ["Jabal Al Hussein", "", 6, 31.974, 35.92],
    ["Jabal Al Webdeh", "", 6, 31.958, 35.922],
    ["Jabal Amman", "", 6, 31.952, 35.918],
    ["Jandaweel", "", 8, 31.96, 35.85],
    ["Jubeiha", "", 7, 32.026, 35.867],
    ["Khalda", "", 4, 31.998, 35.846],
    ["Kilo", "", 5, 32.01, 35.85],
    ["Korsi", "", 4, 31.983, 35.836],
    ["Marj Al Hamam", "", 3, 31.887, 35.836],
    ["Mecca St", "", 7, 31.98, 35.865],
    ["Dahiyet Al Nakheel", "", 3, 31.9, 35.85],
    ["Naour", "", 3, 31.875, 35.83],
    ["Rabieh", "", 5, 31.98, 35.88],
    ["Shmeisani", "", 6, 31.972, 35.9],
    ["Swefieh", "", 1, 31.955, 35.865],
    ["Thuhair", "", 8, 31.97, 35.825],
    ["Tla' Al Ali", "", 7, 32.003, 35.865],
    ["Um Al Kondom", "", 3, 31.885, 35.82],
    ["Um Al Sumaq", "", 4, 31.981, 35.85],
    ["Um Uthaina", "", 2, 31.967, 35.88],
    ["University St", "", 7, 32.015, 35.872],
    ["Wadi Al Seer", "", 8, 31.955, 35.815],
    ["Yasmeen", "", 3, 31.918, 35.905],
    ["Other", "", null, null, null],
  ];
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
  const now = () => new Date().toISOString();

  function fresh() {
    const db = {
      settings: [{ id: 1, event_date: "2026-12-24", start_time: "15:00:00", end_time: "22:30:00", slot_minutes: 30,
        default_capacity: 1, cutoff_hours: 48, borrow_km: 5, booking_open: true, contact_phone: "0796441145",
        cliq_alias: "", price_note: "" }],
      cars: Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: `Car ${i + 1}`, driver: "", phone: "", active: true, sort: i + 1, start_time: null, end_time: null })),
      areas: AREAS.map((a, i) => ({ id: i + 1, name_en: a[0], name_ar: a[1], car_id: a[2], car2_id: null, lat: a[3], lng: a[4], active: true, sort: a[0] === "Other" ? 99 : /Circle/.test(a[0]) ? parseInt(a[0]) : 10 })),
      slot_overrides: [], bookings: [], booking_history: [], messages: [], activity_log: [], seq: 1001, logSeq: 1,
      admins: [{ email: "owner@santa.team", name: "Owner (demo)", is_owner: true }, { email: "sara@santa.team", name: "Sara (demo)", is_owner: false }],
    };
    // A full sample night so the board, lists and driver sheets look real.
    // Seeded, so "reset" always rebuilds the same night.
    let seed = 24;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const DRIVERS = [["Elias", "0790000101"], ["Rami", "0790000102"], ["Nadia", "0790000103"], ["George", "0790000104"],
      ["Hanna", "0790000105"], ["Maya", "0790000106"], ["Fadi", "0790000107"], ["Lina", "0790000108"]];
    db.cars.forEach((c, i) => Object.assign(c, { driver: DRIVERS[i][0], phone: DRIVERS[i][1] }));
    const FAMILIES = ["Haddad", "Khoury", "Nasr", "Saba", "Matar", "Hanna", "Farah", "Azar", "Salameh", "Kawar", "Twal", "Halaseh",
      "Akroush", "Sawalha", "Bandak", "Qaqish", "Shaheen", "Daoud", "Zaghloul", "Abu Jaber", "Malhas", "Hijazin", "Mdanat", "Ammari",
      "Sahawneh", "Nimri", "Hamarneh", "Sunna", "Dababneh", "Rizk", "Asfour", "Atallah", "Bisharat", "Shomali", "Sweis", "Gharib"];
    const KIDS = ["Yara", "Elias", "Lea", "Karim", "Tala", "Jad", "Maria", "George", "Sama", "Adam", "Celine", "Issa", "Rita", "Majd", "Nour", "Tia"];
    const GIFTS = ["", "", "", "Bike for %k, it's hidden in the garage", "Doll house for %k", "%k has been very good this year, please mention school",
      "Two gifts, one for %k and one for the baby", "Football for %k", "%k is shy, please be gentle", "Lego set for %k, wrapped in red"];
    const NOTES = ["", "", "", "", "Ring twice, the bell is quiet", "Building has no elevator", "Grandparents visiting, 9 kids total", "Please park on the side street"];
    const ADDR = ["Building 12, 2nd floor", "Villa next to the pharmacy", "Ground floor, green door", "Building 7, apt 4", "Behind the church, white villa", "3rd floor, apt 9"];
    const slots = ["15:00", "15:30", "16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30", "22:00"];
    const day = (d, h) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();
    const add = (fam, areaName, slot, car, status, ago) => {
      const a = db.areas.find((x) => x.name_en === areaName);
      const kid = pick(KIDS), i = db.bookings.length;
      db.bookings.push({
        id: uuid(), ref: "S" + db.seq++, created_at: day(ago, rnd() * 20), updated_at: day(ago / 2, 1), updated_by: status === "new" ? "Website" : pick(["Sara (demo)", "Owner (demo)"]),
        name: `${fam} family`, phone: "079" + String(1000000 + i * 7919).slice(-7), email: "", area_id: a.id,
        lat: +(a.lat + (rnd() - 0.5) * 0.008).toFixed(5), lng: +(a.lng + (rnd() - 0.5) * 0.008).toFixed(5),
        maps_link: "https://maps.google.com/?q=demo", address_details: pick(ADDR), gift_message: pick(GIFTS).replace("%k", kid),
        notes: pick(NOTES), payment_method: pick(["cash", "cash", "cliq", "transfer"]), paid: status === "confirmed" && rnd() < 0.7, amount: null,
        preferred_time: slot + ":00", slot_time: car ? slot + ":00" : null, car_id: car, status, admin_notes: "", lang: rnd() < 0.4 ? "ar" : "en",
      });
    };
    let f = 0;
    const fam = () => FAMILIES[f++ % FAMILIES.length] + (f > FAMILIES.length ? " " + String.fromCharCode(64 + Math.ceil(f / FAMILIES.length)) : "");
    db.cars.forEach((c) => {
      const zone = db.areas.filter((a) => a.car_id === c.id).map((a) => a.name_en);
      slots.forEach((slot, si) => {
        // Early evening fills up first; leave some gaps so there's room to show live booking.
        if (rnd() > (si < 10 ? 0.75 : 0.45)) return;
        add(fam(), pick(zone), slot, c.id, rnd() < 0.6 ? "confirmed" : "new", 2 + Math.floor(rnd() * 25));
      });
    });
    ["Abdoun", "Swefieh", "Khalda", "Shmeisani"].forEach((a, i) => add(fam(), a, slots[2 + i], null, "waitlist", 1));
    ["Dabouq", "Jubeiha"].forEach((a, i) => add(fam(), a, slots[5 + i], null, "cancelled", 10));
    [["Rana", "Do you visit Fuheis too?"], ["Michel", "Can Santa speak Arabic with the kids?"], ["Dana", "We'd like to change our time to later, ref S1012."]]
      .forEach(([name, message], i) => db.messages.push({ id: uuid(), created_at: day(i + 1, 3), name, phone: "079000020" + i, email: "", message, handled: i === 2 }));
    db.bookings.slice(0, 12).forEach((b, i) => db.activity_log.push({ id: db.logSeq++, at: day(i * 0.5, 2), actor: i % 3 ? "Sara (demo)" : "Owner (demo)",
      action: "changed", entity: "booking", entity_id: b.id, label: `${b.ref} · ${b.name}`, changes: { status: ["new", b.status] } }));
    return db;
  }
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch (e) { db = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
  save();

  const t5 = (v) => (v ? String(v).slice(0, 5) : null);
  // The admin page's only database function (the public ones are never called here).
  const RPC = { is_admin: () => true };

  // ---- Minimal query builder ----
  const PK = { slot_overrides: (r) => r.car_id + "|" + t5(r.slot_time), eve_expenses: (r) => String(r.car_id), eve_car_crew: (r) => String(r.car_id), eve_letters: (r) => String(r.booking_id) };
  function from(table) {
    const q = { filters: [], order: [], op: "select", payload: null, single: false, returning: false, limit: null, lt: null };
    const run = () => {
      if (!db[table]) db[table] = [];
      let rows = db[table];
      const match0 = (r) => q.filters.every(([c, v]) => r[c] === v || String(r[c]) === String(v));
      const before = q.op === "update" ? rows.filter(match0).map((r) => ({ ...r })) : null;
      const match = (r) => q.filters.every(([c, v]) => r[c] === v || String(r[c]) === String(v))
        && (q.ins || []).every(([c, vs]) => vs.some((v) => String(r[c]) === String(v)))
        && (!q.ors || q.ors.some(([c, v]) => String(r[c]) === String(v)));
      let out;
      if (q.op === "select") out = rows.filter(match);
      else if (q.op === "update") {
        out = rows.filter(match);
        out.forEach((r) => {
          const before = { ...r };
          Object.assign(r, q.payload, { updated_at: now() });
          if (table === "bookings") history(before, r);
        });
      } else if (q.op === "insert" && Array.isArray(q.payload)) {
        out = q.payload.map((p) => ({ id: uuid(), ...p }));   // several rows at once (e.g. undo a delete)
        rows.push(...out);
      } else if (q.op === "insert") {
        const r = { ...q.payload };
        if (table === "bookings") Object.assign(r, { id: uuid(), ref: "S" + db.seq++, created_at: now(), updated_at: now(), lang: "en", email: "", maps_link: "", ...q.payload });
        else if (table === "activity_log") Object.assign(r, { id: db.logSeq++, at: now() });
        else if (table === "eve_letters") Object.assign(r, { sends: 1, sent_at: now(), ...q.payload });
        else if (!r.id) r.id = Math.max(0, ...rows.map((x) => x.id || 0)) + 1;
        if (table === "cars") Object.assign(r, { driver: "", phone: "", active: true, ...q.payload });
        if (table === "areas") Object.assign(r, { car_id: null, car2_id: null, lat: null, lng: null, active: true, ...q.payload });
        if (table === "activity_log") rows.unshift(r); else rows.push(r);
        out = [r];
      } else if (q.op === "upsert") {
        const k = PK[table](q.payload);
        db[table] = rows = rows.filter((x) => PK[table](x) !== k);
        rows.push({ ...q.payload }); out = [q.payload];
      } else if (q.op === "delete") {
        out = rows.filter(match); db[table] = rows.filter((r) => !match(r));
        // Same as the database's foreign keys when a car or area goes.
        const ids = out.map((r) => r.id);
        if (table === "cars") {
          (db.areas || []).forEach((a) => { if (ids.includes(a.car_id)) a.car_id = null; if (ids.includes(a.car2_id)) a.car2_id = null; });
          db.slot_overrides = (db.slot_overrides || []).filter((o) => !ids.includes(o.car_id));
          db.eve_expenses = (db.eve_expenses || []).filter((x) => !ids.includes(x.car_id));
          db.eve_car_crew = (db.eve_car_crew || []).filter((x) => !ids.includes(x.car_id));
        }
        if (table === "areas") (db.bookings || []).forEach((b) => { if (ids.includes(b.area_id)) b.area_id = null; });
      }
      if (q.op !== "select") { logChange(table, q.op, out, before); save(); }
      for (const [c, asc] of q.order.slice().reverse()) out = out.slice().sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
      if (q.lt) out = out.filter((r) => r[q.lt[0]] < q.lt[1]);
      if (q.limit) out = out.slice(0, q.limit);
      out = JSON.parse(JSON.stringify(out));
      if (q.head) return { data: null, count: out.length, error: null };
      return { data: q.single ? out[0] ?? null : out, error: null };
    };
    const b = {
      select(_c, o) { if (q.op !== "select") q.returning = true; if (o?.head) q.head = true; return b; },
      or(str) { q.ors = str.split(",").map((p) => { const [c, , v] = p.split("."); return [c, v]; }); return b; },
      order(c, o) { q.order.push([c, o?.ascending !== false]); return b; },
      eq(c, v) { q.filters.push([c, v]); return b; },
      in(c, vs) { (q.ins = q.ins || []).push([c, vs]); return b; },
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
  function history(before, after) {
    const changes = {};
    for (const k of Object.keys(after)) if (!["updated_at", "updated_by"].includes(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k])) changes[k] = [before[k], after[k]];
    if (Object.keys(changes).length) db.booking_history.push({ id: Date.now(), booking_id: after.id, at: now(), by_name: after.updated_by || "admin", changes });
  }

  // Mirror of the database's activity log triggers.
  const ENT = { bookings: "booking", cars: "car", areas: "area", settings: "settings", slot_overrides: "time slot", messages: "message", eve_expenses: "expense", eve_car_crew: "car crew", eve_letters: "christmas letter" };
  function logChange(table, op, rows, before) {
    const ent = ENT[table];
    if (!ent) return;
    const actor = window.__santaActor || "Website";
    rows.forEach((r, i) => {
      let changes = r;
      if (op === "update" || op === "upsert") {
        const old = before?.[i] || {};
        changes = {};
        for (const k of Object.keys(r)) if (!["updated_at", "updated_by"].includes(k) && JSON.stringify(old[k]) !== JSON.stringify(r[k])) changes[k] = [old[k] ?? null, r[k]];
        if (op === "update" && !Object.keys(changes).length) return;
        if (op === "upsert") changes = r;
      }
      const carNm = (id) => db.cars.find((c) => c.id === id)?.name;
      const label = ent === "booking" ? `${r.ref} · ${r.name}` : ent === "car" ? r.name : ent === "area" ? r.name_en : ent === "settings" ? "Night settings"
        : ent === "expense" || ent === "car crew" ? carNm(r.car_id) : ent === "christmas letter" ? (() => { const b = db.bookings.find((x) => x.id === r.booking_id); return b ? `${b.ref} · ${b.name}` : ""; })() : ent === "time slot" ? `${carNm(r.car_id)} at ${String(r.slot_time).slice(0, 5)}` : `Message from ${r.name}`;
      db.activity_log.unshift({ id: db.logSeq++, at: new Date().toISOString(), actor, action: op === "insert" ? "created" : op === "delete" ? "deleted" : op === "upsert" ? "created" : "changed",
        entity: ent, entity_id: r.id != null ? String(r.id) : r.booking_id || null, label, changes });
    });
  }

  let session = null;
  try {
    // Opened from the owner's "Demo mode" button: already signed in as the demo owner.
    if (sessionStorage.getItem("santa-demo") === "1" && !sessionStorage.getItem("santa-demo-session")) sessionStorage.setItem("santa-demo-session", "owner@santa.team");
    const em = sessionStorage.getItem("santa-demo-session"); session = em ? { user: { email: em } } : null;
  } catch (e) {}
  window.SantaDemo = {
    createClient() {
      return {
        rpc: async (name, params) => {
          await new Promise((r) => setTimeout(r, 120));
          try { db = JSON.parse(localStorage.getItem(KEY)) || db; } catch (e) {}
          return RPC[name] ? { data: RPC[name](params || {}), error: null } : { data: null, error: { message: "unknown function " + name } };
        },
        from: (t) => { try { db = JSON.parse(localStorage.getItem(KEY)) || db; } catch (e) {} return from(t); },
        auth: {
          getSession: async () => ({ data: { session } }),
          getUser: async () => ({ data: { user: session?.user || null } }),
          signInWithPassword: async ({ email }) => { session = { user: { email } }; try { sessionStorage.setItem("santa-demo-session", email); } catch (e) {} return { error: null }; },
          signOut: async () => { session = null; try { sessionStorage.removeItem("santa-demo-session"); } catch (e) {} return { error: null }; },
        },
        channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
      };
    },
    reset() { localStorage.removeItem(KEY); location.reload(); },
  };
})();
