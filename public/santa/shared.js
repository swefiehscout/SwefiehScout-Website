// Helpers used by the public pages and the admin dashboard.
(function () {
  const cfg = window.SANTA_CONFIG;
  // Run on sample data in this browser (demo.js) until real Supabase keys are in config.js,
  // or when an owner presses "Demo mode" on the admin page (for presentations; real data is never touched).
  let asked = false;
  try { asked = /\/admin(\.html|\/)?$/.test(location.pathname) && sessionStorage.getItem("santa-demo") === "1"; } catch (e) {}
  const demo = (/YOUR-PROJECT/.test(cfg.SUPABASE_URL) || asked) && window.SantaDemo;
  const sb = demo ? window.SantaDemo.createClient() : window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  if (demo) addEventListener("DOMContentLoaded", () => {
    const tag = document.createElement("div");
    tag.textContent = "Demo preview · sample data";
    tag.style.cssText = "position:fixed;top:10px;right:10px;z-index:99;opacity:.85;background:#c9a24e;color:#1f0508;font:600 12px system-ui;padding:4px 10px;border-radius:999px;pointer-events:none";
    // On phones the top bar has buttons under that corner: sit just above the bottom tabs instead.
    if (document.querySelector(".bottom-nav") && matchMedia("(max-width: 820px)").matches) tag.style.top = "auto", tag.style.bottom = "84px";
    document.body.appendChild(tag);
  });

  // "15:30" -> minutes since midnight
  function toMin(hhmm) {
    const [h, m] = String(hhmm).slice(0, 5).split(":").map(Number);
    return h * 60 + m;
  }
  // minutes -> "15:30"
  function fromMin(min) {
    const h = Math.floor(min / 60) % 24, m = min % 60;
    return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
  }
  // "15:30" -> "3:30 PM"
  function clock(hhmm) {
    const min = toMin(hhmm);
    const h = Math.floor(min / 60) % 24;
    return `${h % 12 || 12}:${String(min % 60).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  }
  // "15:30", 30 -> "3:30 – 4:00 PM"
  function slotLabel(hhmm, slotMinutes) {
    const a = clock(hhmm), b = clock(fromMin(toMin(hhmm) + slotMinutes));
    const [aT, aS] = a.split(" "), [bT, bS] = b.split(" ");
    return aS === bS ? `${aT} to ${bT} ${bS}` : `${a} to ${b}`;
  }
  // Jordanian mobile -> "0791234567"; null if invalid
  function normPhone(raw) {
    let d = String(raw || "").replace(/[^\d+]/g, "");
    d = d.replace(/^00962/, "0").replace(/^\+?962/, "0");
    if (/^7[789]\d{7}$/.test(d)) d = "0" + d;
    return /^07[789]\d{7}$/.test(d) ? d : null;
  }
  // "0791234567" -> "962791234567" for wa.me links
  function waNumber(phone) {
    const p = normPhone(phone);
    return p ? "962" + p.slice(1) : "";
  }
  // A WhatsApp chat link, with an optional message. api.whatsapp.com/send is used rather than wa.me:
  // wa.me redirects there, and on some phones and WhatsApp Desktop the redirect breaks emojis.
  function waLink(phone, text) {
    const n = waNumber(phone);
    return n ? `https://api.whatsapp.com/send?phone=${n}${text ? `&text=${encodeURIComponent(text)}` : ""}` : "";
  }
  // Driver sheets, the same for Christmas Eve and December: only what the driver needs
  // (time, name, phone, area and directions, and the location link on WhatsApp).
  // stops: [{ time, name, phone, area, details, url }]
  function driverText({ title, sub, stops }) {
    const lines = [`🎅 *${title}*`, sub || "", ""];
    stops.forEach((x, i) => {
      lines.push(`*${i + 1}. ${x.time} · ${x.name}*`, `📞 ${x.phone}`,
        `🏠 ${[x.area, x.details].filter(Boolean).join(", ")}`, x.url ? `📍 ${x.url}` : "📍 No location yet, call the family", "");
    });
    if (!stops.length) lines.push("No stops yet.");
    return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").trim();
  }
  // The printed sheet for one car: a clear header and one row per stop, a space to write the payment
  // (or what's already paid) and a box to tick. No links.
  // The top of every printed page: the scout logo and name, the car, the day, and what this page is.
  const sheetHead = (title, date, kind, meta) => `<header class="ds-head">
        <img class="ds-logo" src="/santa/logo.png" alt="">
        <div class="ds-title"><small>Greek Orthodox Scouts &amp; Guides, Swefieh</small><h2>${esc(title)} <span class="ds-kind">${esc(kind)}</span></h2><p>${esc(date)}</p></div>
        <div class="ds-meta">${meta}</div>
      </header>`;
  // Put the pages in place and open the print dialog once the logo has loaded.
  async function printPages(html) {
    const area = document.getElementById("print-area");
    area.innerHTML = html;
    await Promise.race([Promise.all([...area.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 2500))]);
    window.print();
  }
  // On screen, show WhatsApp's *bold* as bold, without the stars (copying keeps them for WhatsApp).
  const waPreview = (text) => esc(text).replace(/\*([^*\n]+)\*/g, "<b>$1</b>");
  function driverSheet({ title, date, driver, phone, team, stops }) {
    const span = stops.length ? ` · ${stopSpan(stops)}` : "";
    return `<section class="ds-page">
      ${sheetHead(title, date, "Stops", `${driver || phone ? `<p>Driver: <b>${esc([driver, phone].filter(Boolean).join(" · "))}</b></p>` : ""}
          <p><b>${stops.length}</b> ${stops.length === 1 ? "stop" : "stops"}${esc(span)}</p>${team ? `<p>Team phone: <b>${esc(team)}</b></p>` : ""}`)}
      ${stops.length ? `<div class="ds-cols"><span></span><span>Time</span><span>Family</span><span>Address</span><span>Payment</span><span>Done</span></div>
      <ol class="ds-list">${stops.map((x, i) => `<li class="ds-stop">
        <span class="ds-n">${i + 1}</span>
        <span class="ds-time">${esc(x.time)}</span>
        <span class="ds-who"><b>${esc(x.name)}</b><span>${esc(x.phone)}</span></span>
        <span class="ds-where"><b>${esc(x.area || "")}</b>${x.details ? `<span>${esc(x.details)}</span>` : ""}${x.url ? "" : `<em>No location yet: call the family</em>`}</span>
        <span class="ds-pay">${x.paid ? `<b>${esc(x.paid)}</b>` : `<span class="ds-paybox"><span class="ds-jd">JD</span><span class="ds-how"><span><i></i>Cash</span><span><i></i>CliQ</span></span></span>`}</span>
        <span class="ds-tick" aria-hidden="true"></span></li>`).join("")}</ol>` : `<p class="ds-empty">No stops yet.</p>`}
    </section>`;
  }
  // A car's crew: the driver (name, phone, role) and up to 4 more people with their roles: 5 at most.
  // The driver's name and phone stay saved on the car itself; the rest is the crew table's.
  // full = false shows only the driver (before the crew table exists).
  const CREW_ROLES = ["Santa", "Mama Santa", "Elf", "ايقاع", "قربة"];
  const roleSelect = (attr, sel, label) => `<select ${attr} aria-label="${label}"><option value="">Role</option>${CREW_ROLES.concat(sel && !CREW_ROLES.includes(sel) ? [sel] : [])
    .map((r) => `<option value="${esc(r)}" ${r === sel ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>`;
  function crewForm(c, drv = {}, full = true) {
    const ppl = (c?.people || []).concat(Array(4).fill({})).slice(0, 4);
    return `<div class="crew">
      <div class="crew-rows"><span class="crew-h">Driver</span><span class="crew-h">${full ? "Role" : ""}</span>
        <input data-crew-driver value="${esc(drv.driver || "")}" aria-label="Driver's name" placeholder="Driver's name">
        ${full ? roleSelect("data-crew-driver-role", c?.driver_role || "", "Driver's role") : "<span></span>"}
        <input class="crew-wide" data-crew-phone value="${esc(drv.phone || "")}" aria-label="Driver's phone" placeholder="Driver's phone, 07…" inputmode="tel">
        ${full ? `<span class="crew-h crew-sep">Name</span><span class="crew-h crew-sep">Role</span>
        ${ppl.map((x, i) => `<input data-crew-name="${i}" value="${esc(x.name || "")}" aria-label="Person ${i + 2} name" placeholder="Person ${i + 2}">
          ${roleSelect(`data-crew-role="${i}"`, x.role || "", `Person ${i + 2} role`)}`).join("")}` : ""}</div>
    </div>`;
  }
  function readCrew(root) {
    const q = (sel) => root.querySelector(sel);
    const people = q("[data-crew-name]") ? [0, 1, 2, 3].map((i) => ({ name: q(`[data-crew-name="${i}"]`).value.trim(), role: q(`[data-crew-role="${i}"]`).value })).filter((x) => x.name) : [];
    return { driver: q("[data-crew-driver]").value.trim(), phone: q("[data-crew-phone]").value.trim(),
      crew: { vehicle: "", driver_role: q("[data-crew-driver-role]")?.value || "", people } };
  }
  // Fill a crew form (e.g. copied from another day) without saving.
  function fillCrew(root, c) {
    const q = (sel) => root.querySelector(sel);
    q("[data-crew-driver-role]").value = c?.driver_role || "";
    [0, 1, 2, 3].forEach((i) => { const x = (c?.people || [])[i] || {}; q(`[data-crew-name="${i}"]`).value = x.name || ""; q(`[data-crew-role="${i}"]`).value = x.role || ""; });
  }
  const stopSpan = (stops) => (stops.length ? `${stops[0].time.split(" to ")[0]} to ${stops[stops.length - 1].time.split(" to ").pop()}` : "");
  // The front sheet of a car's package: the car, its areas and crew, rows for expenses, and the money
  // at the end. Printed before the car's stops sheet.
  function carFront({ title, date, team, crew, driver, stops }) {
    const areas = [...new Set(stops.map((x) => x.area).filter(Boolean))];
    const ppl = [{ name: driver || "", role: ["Driver", crew?.driver_role].filter(Boolean).join(" · ") }].concat(crew?.people || [], Array(4).fill({})).slice(0, 5);
    const blank = `<span class="df-blank"></span>`;
    return `<section class="ds-page df">
      ${sheetHead(title, date, "Car package", `<p><b>${stops.length}</b> ${stops.length === 1 ? "stop" : "stops"}${stops.length ? ` · ${esc(stopSpan(stops))}` : ""}</p>${team ? `<p>Team phone: <b>${esc(team)}</b></p>` : ""}`)}
      <div class="df-grid">
        <div class="df-box"><h3>Areas</h3>
          ${areas.length ? `<ul class="df-areas">${areas.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : blank}</div>
        <div class="df-box"><h3>The crew</h3>
          <table class="df-tbl"><thead><tr><th>Name</th><th>Role</th></tr></thead><tbody>
          ${ppl.map((x) => `<tr><td>${esc(x.name || "")}</td><td>${esc(x.role || "")}</td></tr>`).join("")}</tbody></table></div>
      </div>
      <div class="df-box"><h3>Expenses</h3>
        <table class="df-tbl df-exp"><thead><tr><th>What</th><th>Amount (JD)</th></tr></thead><tbody>
        ${Array(8).fill(`<tr><td></td><td></td></tr>`).join("")}
        <tr class="df-total"><td>Total expenses</td><td></td></tr></tbody></table></div>
      <div class="df-box"><h3>At the end</h3>
        <div class="df-money"><div><span>Cash collected</span><i></i></div><div><span>CliQ received</span><i></i></div><div><span>Expenses</span><i></i></div><div><span>Handed to (name and signature)</span><i></i></div></div></div>
    </section>`;
  }
  function km(lat1, lng1, lat2, lng2) {
    if ([lat1, lng1, lat2, lng2].some((v) => v == null)) return null;
    const r = (x) => (x * Math.PI) / 180;
    const a = Math.sin(r(lat2 - lat1) / 2) ** 2 +
      Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(a));
  }
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  // Opens the pin in Google Maps (falls back to the family's own link).
  function mapsUrl(b) {
    if (b.lat != null && b.lng != null) return `https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}`;
    return safeLink(b.maps_link);
  }
  // Starts Google Maps driving directions to the pin.
  function navUrl(b) {
    if (b.lat != null && b.lng != null) return `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}&travelmode=driving`;
    return safeLink(b.maps_link);
  }
  // Only ever link to web addresses (never "javascript:" and the like).
  const safeLink = (u) => (/^https?:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "");

  // ================= Map pin =================

  // Pull coordinates out of a Google Maps link (or plain "31.95, 35.86"). Short links can't be read.
  function parseMapsLink(text) {
    const t = String(text || "").trim();
    if (!t) return null;
    const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /[?&](?:q|query|ll|destination|daddr)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/,
      /@(-?\d+\.\d+),(-?\d+\.\d+)/, /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/];
    for (const re of pats) {
      const m = t.match(re);
      if (m) {
        const lat = Number(m[1]), lng = Number(m[2]);
        if (lat > 29 && lat < 33.5 && lng > 34.8 && lng < 39.5) return { lat, lng };
      }
    }
    return null;
  }
  const isShortMapsLink = (t) => /goo\.gl|maps\.app/i.test(String(t || ""));

  // A Leaflet map where you tap to drop (and drag to adjust) one pin.
  function pinPicker(el, opts = {}) {
    const map = L.map(el, { scrollWheelZoom: false }).setView(opts.center || [31.965, 35.88], opts.zoom || 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    let marker = null, pos = null;
    function set(lat, lng, pan) {
      pos = { lat: +Number(lat).toFixed(6), lng: +Number(lng).toFixed(6) };
      if (!marker) {
        marker = L.marker([pos.lat, pos.lng], { draggable: true }).addTo(map);
        marker.on("dragend", () => { const p = marker.getLatLng(); set(p.lat, p.lng); });
      } else marker.setLatLng([pos.lat, pos.lng]);
      if (pan) map.setView([pos.lat, pos.lng], Math.max(map.getZoom(), 16));
      el.classList.remove("invalid");
      opts.onChange && opts.onChange(pos);
    }
    map.on("click", (e) => set(e.latlng.lat, e.latlng.lng));
    if (opts.lat != null && opts.lng != null) set(opts.lat, opts.lng, true);
    setTimeout(() => map.invalidateSize(), 80);
    return { map, set, get: () => pos, view: (lat, lng, z) => map.setView([lat, lng], z || 15) };
  }

  // The public settings, fetched once per page and shared (home uses them in three places).
  let configReq = null;
  const publicConfig = () => configReq || (configReq = sb.rpc("public_config"));

  window.Santa = { cfg, sb, demo: !!demo, publicConfig, toMin, fromMin, clock, slotLabel, normPhone, waNumber, waLink, driverText, waPreview, driverSheet, printPages, crewForm, readCrew, fillCrew, carFront, km, esc, mapsUrl, navUrl, parseMapsLink, isShortMapsLink, pinPicker };
})();
