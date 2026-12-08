// Santa in December: the timing rules, the same as the database (supabase/santa-december-schema.sql:
// dec_lanes, dec_slot_list, dec_lane_free, dec_home_lane), which follow Christmas Eve's rules per day.
// Used by the December admin page and by demo mode.
//
//   * Every day runs Car 1 on the season's hours unless that day's settings add cars or change hours.
//     With two or more, each car is a "lane" (a column on the schedule): more cars, more places at each time.
//     The website books a car that already has that area at nearby times (else that day), then the car with
//     the most room; this is only a preference, and the team can move any booking.
//     With one, the day is one lane (key 0) and every booking goes in that car.
//   * Time slots of slot_minutes; each lane has default_capacity places per slot, unless that
//     day/lane/slot has an override (other places, or blocked).
//   * A visit holds every slot from its time until its "until" (events), else one slot.
window.SantaDecTiming = function (get) {
  const ACTIVE = ["new", "confirmed", "done"];
  const min = (t) => { const [h, m] = String(t).slice(0, 5).split(":").map(Number); return h * 60 + m; };
  const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  // The season's hours (Setup): every car's hours unless a day's settings change them.
  const dayHours = () => { const s = get().settings; return { a: min(s.start_time), z: min(s.end_time) }; };
  const byCol = (a, b) => a.sort - b.sort || a.id - b.id;
  // Car 1: the car every day runs unless its settings say otherwise.
  const firstCar = () => [...get().cars].sort(byCol)[0] || null;
  // Does this day have its own cars (its settings were changed)?
  const dayChanged = (d) => get().dayCars.some((r) => r.day === d && get().cars.some((c) => c.id === r.car_id));
  // The cars running on a day, in column order, with that day's driver, phone and hours
  // (empty hours = the season's).
  function runningCars(d) {
    const { cars, dayCars } = get();
    const rows = dayCars.filter((r) => r.day === d)
      .map((r) => { const c = cars.find((k) => k.id === r.car_id); return c ? { ...c, driver: r.driver || "", phone: r.phone || "", start_time: r.start_time || null, end_time: r.end_time || null } : null; })
      .filter(Boolean).sort(byCol);
    if (rows.length) return rows;
    const c = firstCar();
    return c ? [{ ...c, driver: "", phone: "", start_time: null, end_time: null }] : [];
  }
  function lanes(d) {
    const cs = runningCars(d), dh = dayHours();
    const hours = (c) => ({ a: c && c.start_time ? min(c.start_time) : dh.a, z: c && c.end_time ? min(c.end_time) : dh.z });
    if (cs.length >= 2) return cs.map((c) => ({ key: c.id, car: c, ...hours(c) }));
    return [{ key: 0, car: cs[0] || null, ...hours(cs[0]) }];
  }
  const isMulti = (d) => lanes(d).length >= 2;
  const step = () => get().settings.slot_minutes;
  function slotList(d) {
    const ls = lanes(d), a = Math.min(...ls.map((l) => l.a)), z = Math.max(...ls.map((l) => l.z)), out = [];
    for (let m = a; m <= z - step(); m += step()) out.push(m);
    return out;
  }
  const override = (d, key, m) => get().overrides.find((o) => o.day === d && Number(o.car_key) === key && min(o.slot_time) === m);
  const laneWorks = (d, key, m) => { const l = lanes(d).find((x) => x.key === key); return !!l && m >= l.a && m + step() <= l.z; };
  // Places in a slot (before visits): 0 if blocked or outside the car's hours.
  function capacity(d, key, m) {
    const o = override(d, key, m);
    if (!laneWorks(d, key, m) || (o && o.blocked)) return 0;
    return o && o.capacity != null ? o.capacity : get().settings.default_capacity;
  }
  const holds = (v, m) => v.visit_time && ACTIVE.includes(v.status)
    && min(v.visit_time) < m + step() && (v.until_time ? min(v.until_time) : min(v.visit_time) + step()) > m;
  // Visits taking a place in this lane at this slot.
  const usedIn = (d, key, m, ignoreId) => get().visits.filter((v) => v.day === d && v.id !== ignoreId && (key === 0 || v.car_id === key) && holds(v, m));
  const free = (d, key, m, ignoreId) => Math.max(0, capacity(d, key, m) - usedIn(d, key, m, ignoreId).length);
  // The lane the website would book at a time (null = no car has room): any running car.
  // Softly keeps areas together: first a car with a family from the same area within 90 minutes,
  // then a car with that area at any time that day; then the most room, then fewer visits that day.
  function homeLane(d, m, area) {
    const ls = lanes(d), { visits } = get();
    const ok = ls.filter((l) => free(d, l.key, m) > 0);
    const mine = (k) => visits.filter((v) => v.day === d && v.car_id === k && ACTIVE.includes(v.status));
    const busy = (k) => mine(k).length;
    const same = (k, w) => (area ? mine(k).some((v) => v.area_id === Number(area) && v.visit_time && (w == null || Math.abs(min(v.visit_time) - m) <= w)) : false);
    ok.sort((x, y) => same(y.key, 90) - same(x.key, 90) || same(y.key) - same(x.key) || free(d, y.key, m) - free(d, x.key, m) || busy(x.key) - busy(y.key) || x.key - y.key);
    return ok.length ? ok[0].key : null;
  }
  // The lane a visit sits in on its day: its car on a multi-car day ("none" if it has no running car), else 0.
  const laneOf = (v) => (!isMulti(v.day) ? 0 : lanes(v.day).some((l) => l.key === v.car_id) ? v.car_id : "none");
  // Totals for a day: places (all slots of all lanes) and how many are still free.
  function dayTotals(d) {
    let places = 0, open = 0;
    for (const l of lanes(d)) for (const m of slotList(d)) { places += capacity(d, l.key, m); open += free(d, l.key, m); }
    return { places, free: open };
  }
  // The car for a new visit in a lane (key 0 = the day's only car, if any).
  const carFor = (d, key) => (key ? key : (lanes(d)[0].car ? lanes(d)[0].car.id : null));
  return { ACTIVE, firstCar, dayChanged, min, hm, dayHours, runningCars, lanes, isMulti, slotList, override, laneWorks, capacity, holds, usedIn, free, homeLane, laneOf, dayTotals, carFor };
};
