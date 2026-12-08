// Santa in December: the public booking page (/christmas/december).
// Like Christmas Eve: families choose a day, their area and a free time, and book; the team calls to confirm.
// No waitlist: taken times can't be chosen.
(function () {
  const { normPhone, esc, slotLabel } = window.Santa;
  const demo = window.SantaDecDemo && window.SantaDecDemo.on;
  const sb = demo ? window.SantaDecDemo.createClient() : window.Santa.sb;
  const $ = (id) => document.getElementById(id);

  let config = null;
  let day = null;       // "2026-12-16"
  let time = null;      // "19:30"
  let slots = [];       // [{slot, available}] for the chosen day and area
  let loading = false, loadFailed = false;
  const label = (t) => slotLabel(t, config.slot_minutes);

  const longDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const dayInfo = (d) => config.days.find((x) => x.day === d);
  // Some days only take certain areas (set by the team). No list = every area.
  const takes = (d, area) => { const l = dayInfo(d)?.areas; return !area || !l || !l.length || l.includes(Number(area)); };
  const areaNames = (d) => (dayInfo(d)?.areas || []).map((id) => config.areas.find((a) => a.id === id)?.en).filter(Boolean).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const phone = () => String(config.contact_phone || "").trim();
  const telLink = () => `<a href="tel:${esc(phone().replace(/[^\d+]/g, ""))}">${esc(phone())}</a>`;

  if (demo) addEventListener("DOMContentLoaded", () => {
    const tag = document.createElement("div");
    tag.textContent = "Demo preview · sample data";
    tag.style.cssText = "position:fixed;bottom:10px;left:10px;z-index:99;opacity:.9;background:#1d4a2e;color:#fff;font:600 12px system-ui;padding:4px 10px;border-radius:999px;pointer-events:none";
    document.body.appendChild(tag);
  });

  // ---------- Step 1: the calendar ----------
  const STATE_LABEL = { open: "Open", few: "Few left", full: "Full", call: "Call us", closed: "Closed", past: "", eve: "Eve" };
  function renderCalendar() {
    const first = config.days[0].day;
    const lead = new Date(first + "T12:00:00Z").getUTCDay(); // Sunday first
    const head = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => `<span class="wd">${w}</span>`).join("");
    const blanks = Array.from({ length: lead }, () => `<span></span>`).join("");
    const cells = config.days.map((x) => {
      const n = Number(x.day.slice(8, 10));
      const other = ["open", "few"].includes(x.state) && !takes(x.day, $("area").value);
      const aria = `${longDay(x.day)}: ${other ? "not visiting your area" : x.state === "eve" ? "Christmas Eve" : x.state === "few" ? "few places left" : x.state === "past" ? "passed" : STATE_LABEL[x.state].toLowerCase()}`;
      return `<button type="button" class="day ${other ? "notarea" : x.state}${x.day === config.today ? " today" : ""}" data-day="${x.day}" aria-label="${esc(aria)}"
        aria-pressed="${x.day === day}" ${x.state === "past" ? "disabled" : ""}>${n}<small>${other ? "Not your area" : STATE_LABEL[x.state] || "&nbsp;"}</small></button>`;
    }).join("");
    $("cal").innerHTML = head + blanks + cells;
    $("cal").querySelectorAll(".day").forEach((b) => (b.onclick = () => pickDay(b.dataset.day)));
  }
  function pickDay(d) {
    const x = dayInfo(d);
    $("day-err").hidden = true;
    const note = $("day-note");
    const call = phone() ? `Please call us on ${telLink()} and we'll do our best to fit you in.` : `Please <a href="/christmas/contact">send us a message</a> and we'll do our best to fit you in.`;
    const msg = {
      eve: `<p><b>Christmas Eve has its own booking form.</b> <a href="/christmas/christmas-eve">Book a Christmas Eve visit</a></p>`,
      full: `<p><b>${esc(longDay(d))} is fully booked.</b> Please choose another day. ${call}</p>`,
      call: `<p><b>Online booking for ${esc(longDay(d))} has closed</b> (we need ${config.cutoff_days} days' notice). ${call}</p>`,
      closed: `<p><b>We're not visiting on ${esc(longDay(d))}.</b> Please choose another day.</p>`,
    }[x.state];
    if (msg) {
      note.innerHTML = msg; note.hidden = false;
      return;
    }
    note.hidden = true;
    if (day !== d) time = null;
    day = d;
    renderCalendar();
    loadSlots();
  }

  // ---------- Step 2: area and a free time ----------
  async function loadSlots() {
    const area = Number($("area").value);
    slots = []; loadFailed = false;
    if (!day || !area || !takes(day, area)) return renderTimes();
    loading = true; renderTimes();
    const { data, error } = await sb.rpc("dec_public_slots", { p_day: day, p_area: area });
    loading = false;
    if (error) { console.error(error); loadFailed = true; }
    slots = data || [];
    if (time && !slots.some((x) => x.slot === time && x.available)) time = null;
    renderTimes();
  }
  function renderTimes() {
    const box = $("slots");
    const empty = (html) => (box.innerHTML = `<div class="slots-empty" style="grid-column:1/-1">${html}</div>`);
    if (!day) return empty("Choose a day first to see the free times.");
    if (!$("area").value) return empty("Choose your area to see the free times.");
    if (!takes(day, $("area").value)) return empty(`On ${esc(longDay(day))} Santa only visits ${esc(areaNames(day).join(", "))}. Please choose another day.`);
    if (loading) return empty("Loading the free times…");
    if (loadFailed) { empty(`We couldn't load the times. <button type="button" class="ghost" id="slots-retry">Try again</button>`); $("slots-retry").onclick = loadSlots; return; }
    const anyFree = slots.some((x) => x.available);
    const call = phone() ? ` Please call us on ${telLink()}.` : "";
    box.innerHTML = `<p class="day-pick" style="grid-column:1/-1">${esc(longDay(day))}</p>` +
      (anyFree ? "" : `<div class="slots-empty" style="grid-column:1/-1">Every time is taken in your area on this day. Please choose another day.${call}</div>`) +
      slots.map((x) => `<button type="button" class="slot${x.available ? "" : " taken"}" data-t="${esc(x.slot)}" aria-pressed="${time === x.slot}" ${x.available ? "" : "disabled"}>
        <span class="t">${esc(label(x.slot))}</span><small>${x.available ? "Available" : "Taken"}</small></button>`).join("");
    box.querySelectorAll(".slot:not(:disabled)").forEach((b) => (b.onclick = () => {
      time = b.dataset.t;
      $("time-err").hidden = true;
      renderTimes();
      box.querySelector(`.slot[data-t="${time}"]`)?.focus();
    }));
  }

  // ---------- Step 3: details ----------
  function fillAreas() {
    const sorted = [...config.areas].sort((a, b) =>
      a.en === "Other" ? 1 : b.en === "Other" ? -1 : a.en.localeCompare(b.en, "en", { numeric: true }));
    $("area").innerHTML = `<option value="" disabled selected>Choose the area</option>` +
      sorted.map((a) => `<option value="${a.id}">${esc(a.en)}</option>`).join("");
  }
  $("area").addEventListener("change", () => { $("area").classList.remove("invalid"); renderCalendar(); loadSlots(); });
  $("maps").addEventListener("input", () => { $("maps").classList.remove("invalid"); $("maps-err").hidden = true; });
  document.querySelectorAll("input[name=kind]").forEach((r) => r.addEventListener("change", () => ($("kind-err").hidden = true)));
  document.querySelectorAll("input[name=pay]").forEach((r) => r.addEventListener("change", () => ($("pay-err").hidden = true)));
  const looksLikeMaps = (v) => /google\.[a-z.]+\/maps|maps\.google|goo\.gl|maps\.app/i.test(v);

  function validate() {
    let ok = true, first = null;
    const fail = (el) => { ok = false; first = first || el; };
    const mark0 = (el, bad) => { el.classList.toggle("invalid", bad); if (bad) fail(el); };
    if (!day) { $("day-err").hidden = false; fail($("cal")); }
    mark0($("area"), !$("area").value);
    if (day && !time) { $("time-err").hidden = false; fail($("slots")); }
    if (!document.querySelector("input[name=kind]:checked")) { $("kind-err").hidden = false; fail(document.querySelector(".pay.kind")); }
    if (!document.querySelector("input[name=pay]:checked")) { $("pay-err").hidden = false; fail(document.querySelector(".pay.paywith")); }
    const mark = (el, bad) => { el.classList.toggle("invalid", bad); if (bad) fail(el); };
    mark($("name"), $("name").value.trim().length < 2);
    const phoneBad = !normPhone($("phone").value);
    mark($("phone"), phoneBad);
    $("phone-err").hidden = !phoneBad;
    const mapsBad = !looksLikeMaps($("maps").value.trim());
    mark($("maps"), mapsBad);
    $("maps-err").hidden = !mapsBad;
    if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
    return ok;
  }

  const REASONS = {
    closed: "Booking has just closed. Please call us.",
    day: "Please choose a day.",
    day_closed: "We're not visiting on that day any more. Please choose another day.",
    area_day: "Santa isn't visiting your area on that day. Please choose another day.",
    name: "Please enter your name.",
    phone: "Please check the mobile number.",
    kind: "Please choose a home visit or an event.",
    area: "Please choose the area.",
    maps: "Please paste a Google Maps link to the place.",
    slot: "Please choose a time again.",
    duplicate: "This mobile number already has a booking on that day. Call us if you need to change it.",
    pay: "Please choose how you will pay.",
    long: "Some of your answers are too long. Please shorten them and try again.",
    busy: "We're getting a lot of bookings right now. Please try again in a few minutes.",
  };

  async function refreshDays() {
    const { data } = await sb.rpc("dec_public_config");
    if (data) { config = data; renderCalendar(); }
  }

  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    showError("");
    if (!validate()) return;
    const btn = $("submit");
    btn.disabled = true;
    btn.textContent = "Booking…";
    const { data, error } = await sb.rpc("dec_public_book", {
      p_day: day, p_slot: time, p_kind: document.querySelector("input[name=kind]:checked").value,
      p_name: $("name").value, p_phone: normPhone($("phone").value), p_area: Number($("area").value),
      p_maps_link: $("maps").value, p_address: $("address").value, p_notes: $("notes").value,
      p_pay: document.querySelector("input[name=pay]:checked").value,
    });
    btn.disabled = false;
    btn.textContent = "Book My Visit";
    if (error || !data) { console.error(error); return showError("Your booking didn't go through. Check your connection and try again."); }
    if (data.ok) return showDone(data);
    if (data.reason === "full") {
      // Someone took the time while they were filling in the form.
      const taken = time;
      await refreshDays();
      await loadSlots();
      $("slots").scrollIntoView({ behavior: "smooth", block: "center" });
      const s = (data.suggestions || []).map((t) => label(t));
      return showError(`Someone booked ${label(taken)} just before you.` + (s.length ? ` Free times nearby: ${s.join(", ")}. Choose one above.` : " Please choose another day."));
    }
    if (data.reason === "call") {
      const d = day;
      day = null; time = null;
      await refreshDays();
      renderTimes();
      pickDay(d);
      $("cal").scrollIntoView({ behavior: "smooth", block: "center" });
      return showError("Online booking for that day has just closed. Please call us.");
    }
    showError(REASONS[data.reason] || "Something went wrong. Please try again.");
  });
  function showError(msg) {
    $("form-error").innerHTML = msg ? esc(msg) + (phone() && msg ? ` Questions? Call ${telLink()}.` : "") : "";
    $("form-error").hidden = !msg;
  }

  function showDone(res) {
    $("form").hidden = true;
    const r = $("result");
    r.hidden = false;
    r.innerHTML = `
      <p class="eyebrow">Booking received</p>
      <h2>We'll Call You to Confirm</h2>
      <div class="ticket">
        <span class="label">Booking number</span>
        <span class="ref">${esc(res.ref)}</span>
        <span class="t">${esc(longDay(res.day))} · ${esc(label(res.time))}</span>
      </div>
      <p>Your time is held for you. Our team will call you to confirm it. Please keep your booking number.</p>
      ${phone() ? `<p>Questions? Call us on <strong>${esc(phone())}</strong></p>` : ""}
      <button type="button" class="ghost" id="again">Book another visit</button>`;
    $("again").onclick = () => location.reload();
    r.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function showClosed(kind) {
    $("loading").hidden = true;
    $("form").hidden = true;
    $("closed").hidden = false;
    const call = phone() ? `<a class="btn-primary" href="tel:${esc(phone().replace(/[^\d+]/g, ""))}">Call ${esc(phone())}</a>` : "";
    const C = {
      paused: ["🛷", "Bookings open soon", "We're getting Santa's sleigh ready for December. Please check back again soon. "
        + (phone() ? `You can also call us on <strong>${esc(phone())}</strong>.` : ""), call + `<a class="btn-secondary" href="/christmas/contact">Ask a Question</a>`],
      over: ["🎄", "Thank you, see you next year", "Santa's December visits are over for this year. Thank you for welcoming us. See you next Christmas!", ""],
    }[kind];
    $("closed-icon").textContent = C[0];
    $("closed-title").textContent = C[1];
    $("closed-text").innerHTML = C[2];
    $("closed-action").innerHTML = C[3];
    $("closed-action").hidden = !C[3];
  }

  // ---------- Start ----------
  async function start() {
    const { data, error } = await sb.rpc("dec_public_config");
    if (error || !data) {
      console.error(error);
      $("loading").querySelector("p").textContent = "We couldn't open the booking form. Check your connection and refresh the page.";
      return;
    }
    config = data;
    $("loading").hidden = true;
    $("date-tag").textContent = `1 to 31 December ${config.year}`;
    $("cal-title").textContent = `December ${config.year}`;
    if (config.today > config.days[config.days.length - 1].day) return showClosed("over");
    if (!config.open) return showClosed("paused");
    $("form").hidden = false;
    fillAreas();
    renderCalendar();
    renderTimes();
  }
  start();
})();
