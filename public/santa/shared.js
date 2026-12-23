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
  // The top of every printed page: the scout logo, the car and the day.
  const sheetHead = (title, date, meta) => `<header class="ds-head">
        <img class="ds-logo" src="/santa/logo.png" alt="">
        <div class="ds-title"><h2>${esc(title)}</h2><p>${esc(date)}</p></div>
        <div class="ds-meta">${meta}</div>
      </header>`;
  // "Download each car": every car's pages as its own A4 PDF, all in one zip. The pages are drawn
  // off-screen with the print styles, so each PDF looks the same as the printed package.
  const loadScript = (src) => new Promise((ok, bad) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const el = document.createElement("script"); el.src = src; el.onload = ok; el.onerror = () => bad(new Error("couldn't load " + src)); document.head.appendChild(el);
  });
  const saveBlob = (blob, name) => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  // One car = its PDF; several cars = one zip with a PDF for each.
  // A package's pages exactly as they go into the PDF: each drawn off-screen with the page styles,
  // placed on A4 (mm) inside 12 mm margins; a page taller than that is shrunk to fit.
  async function pdfPages(html) {
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
    const box = document.createElement("div");
    box.className = "pdf-render"; document.body.appendChild(box);
    try {
      box.innerHTML = html;
      await Promise.all([...box.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
      const out = [];
      for (const page of box.querySelectorAll(".ds-page")) {
        const cv = await html2canvas(page, { scale: 2, backgroundColor: "#fff", useCORS: true, logging: false });
        let w = 186, h = (cv.height * w) / cv.width;
        if (h > 273) { w = (w * 273) / h; h = 273; }
        out.push({ img: cv.toDataURL("image/jpeg", 0.85), x: 12 + (186 - w) / 2, y: 12, w, h });
      }
      return out;
    } finally { box.remove(); }
  }
  async function downloadPdfs(files, zipName) {
    await Promise.all(["https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
      "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"].map(loadScript));
    const zip = new JSZip();
    for (const f of files) {
      const pdf = new jspdf.jsPDF({ unit: "mm", format: "a4" });
      (await pdfPages(f.html)).forEach((p, i) => { if (i) pdf.addPage(); pdf.addImage(p.img, "JPEG", p.x, p.y, p.w, p.h); });
      if (files.length === 1) return saveBlob(pdf.output("blob"), f.name + ".pdf");
      zip.file(f.name + ".pdf", pdf.output("blob"));
    }
    saveBlob(await zip.generateAsync({ type: "blob" }), zipName + ".zip");
  }
  // Copy text (falls back to a hidden text box where the clipboard isn't allowed).
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      const ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0;top:0";
      document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {} ta.remove(); return ok;
    }
  }
  // Driver sheets: the chosen car's panel, its name, driver and stops, then big buttons (no preview).
  const ICON = {
    print: '<svg viewBox="0 0 24 24"><path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
    wa: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  };
  function sheetPanel({ title, driver, phone, stops, printId, printSub, copyId, waHref, noPhone }) {
    const meta = [driver ? `Driver: ${driver}` : "No driver set", phone, `${stops.length} ${stops.length === 1 ? "stop" : "stops"}`, stops.length ? stopSpan(stops) : ""].filter(Boolean).join(" · ");
    return `<div class="panel sc">
      <div class="sc-head"><h3>${esc(title)}</h3><p>${esc(meta)}</p></div>
      <div class="sc-btns">
        <button class="sc-btn main" id="${printId}">${ICON.download}<span><b>Download ${esc(title)} (PDF)</b><small>${esc(printSub)}</small></span></button>
        <button class="sc-btn" id="${copyId}">${ICON.copy}<span><b>Copy WhatsApp message</b><small>The stops, to paste in any chat</small></span></button>
        ${waHref ? `<a class="sc-btn" target="_blank" rel="noopener" href="${waHref}">${ICON.wa}<span><b>Send to ${esc(driver || "the driver")} on WhatsApp</b><small>Opens the chat with the stops ready</small></span></a>`
          : noPhone ? `<button class="sc-btn off" id="sc-nophone">${ICON.wa}<span><b>Send to the driver on WhatsApp</b><small>No driver phone yet: ${esc(noPhone)}</small></span></button>` : ""}
      </div>
      <div class="sc-more"><button class="btn link" id="pv-print">Preview the PDF</button><button class="btn link" id="pv-msg">Preview message</button></div></div>`;
  }
  // Driver sheets: the panel for every car at once (under the chosen car's panel).
  function allCarsPanel({ cars, stops, pdfId }) {
    return `<div class="panel sc">
      <div class="sc-head"><h3>All cars</h3><p>${cars} ${cars === 1 ? "car" : "cars"} · ${stops} ${stops === 1 ? "stop" : "stops"}</p></div>
      <div class="sc-btns">
        <button class="sc-btn" id="${pdfId}">${ICON.download}<span><b>Download all cars (PDF)</b><small>One zip with a PDF for each car</small></span></button>
      </div></div>`;
  }
  // Preview: the PDF's own pages, each on an A4 sheet with its margins, exactly as it downloads.
  async function showPages(el, html) {
    el.innerHTML = `<p class="muted pv-wait">Preparing the pages…</p>`;
    const pages = await pdfPages(html);
    el.innerHTML = `<div class="pv-pages">${pages.map((p) => `<div class="pv-sheet"><img src="${p.img}" alt=""
      style="left:${(p.x / 210) * 100}%;top:${(p.y / 297) * 100}%;width:${(p.w / 210) * 100}%"></div>`).join("")}</div>`;
  }
  // On screen, show WhatsApp's *bold* as bold, without the stars (copying keeps them for WhatsApp).
  const waPreview = (text) => esc(text).replace(/\*([^*\n]+)\*/g, "<b>$1</b>");
  function driverSheet({ title, date, driver, phone, stops }) {
    const span = stops.length ? ` · ${stopSpan(stops)}` : "";
    return `<section class="ds-page">
      ${sheetHead(title, date, `${driver || phone ? `<p>Driver: <b>${esc([driver, phone].filter(Boolean).join(" · "))}</b></p>` : ""}
          <p><b>${stops.length}</b> ${stops.length === 1 ? "stop" : "stops"}${esc(span)}</p>`)}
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
  // A car's route as one picture for print: OpenStreetMap tiles fitted to the stops, the route as a
  // dashed line and numbered pins. pts: [{ lat, lng, n }]. A small JPEG, so the PDF stays light.
  // Gives null when there's nothing to show or the map can't load (the page then says so).
  async function routeMap(pts, W = 1000, H = 920) {
    pts = pts.filter((p) => p.lat != null && p.lng != null);
    if (!pts.length) return null;
    // World pixels at zoom 0, then the exact (fractional) zoom that fits every house with a small margin.
    const x0 = (lng) => ((lng + 180) / 360) * 256;
    const y0 = (lat) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 256; };
    const pad = 45, X0 = pts.map((p) => x0(p.lng)), Y0 = pts.map((p) => y0(p.lat));
    const sx = Math.max(...X0) - Math.min(...X0), sy = Math.max(...Y0) - Math.min(...Y0);
    const zf = Math.min(16, Math.log2(Math.min(sx ? (W - 2 * pad) / sx : Infinity, sy ? (H - 2 * pad) / sy : Infinity)));
    // Tiles from the whole zoom just below, drawn a little larger (k is 1 to 2), so street names stay readable.
    const z = Math.max(3, Math.floor(zf)), k = 2 ** (zf - z), n = 2 ** z;
    const cx = ((Math.max(...X0) + Math.min(...X0)) / 2) * n, cy = ((Math.max(...Y0) + Math.min(...Y0)) / 2) * n;
    const toX = (wx) => (wx - cx) * k + W / 2, toY = (wy) => (wy - cy) * k + H / 2;
    const S = 2, cv = document.createElement("canvas");
    cv.width = W * S; cv.height = H * S;
    const ctx = cv.getContext("2d");
    ctx.scale(S, S); ctx.fillStyle = "#eee"; ctx.fillRect(0, 0, W, H);
    const jobs = [], T = 256 * k;
    for (let tx = Math.floor((cx - W / 2 / k) / 256); tx <= Math.floor((cx + W / 2 / k) / 256); tx++)
      for (let ty = Math.floor((cy - H / 2 / k) / 256); ty <= Math.floor((cy + H / 2 / k) / 256); ty++)
        jobs.push(new Promise((ok) => {
          const img = new Image(); img.crossOrigin = "anonymous";
          img.onload = () => { ctx.drawImage(img, toX(tx * 256), toY(ty * 256), T + 0.5, T + 0.5); ok(true); };
          img.onerror = () => ok(false);
          img.src = `https://tile.openstreetmap.org/${z}/${((tx % n) + n) % n}/${ty}.png`;
        }));
    const got = await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(() => r(null), 10000))]);
    if (!got || !got.some(Boolean)) return null;
    const P = pts.map((p) => [toX(x0(p.lng) * n), toY(y0(p.lat) * n)]);
    if (P.length > 1) {
      ctx.setLineDash([8, 6]); ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(142,27,27,.85)";
      ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.setLineDash([]);
    }
    // Later stops first, so stop 1 sits on top where pins overlap.
    pts.map((p, i) => [p, P[i]]).reverse().forEach(([p, [x, y]]) => {
      ctx.beginPath(); ctx.arc(x, y, 13, 0, 2 * Math.PI); ctx.fillStyle = "#8e1b1b"; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = "#fff"; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = "bold 13px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(p.n), x, y + 0.5);
    });
    const at = "© OpenStreetMap contributors";
    ctx.font = "10px system-ui, sans-serif"; const tw = ctx.measureText(at).width;
    ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.fillRect(W - tw - 10, H - 16, tw + 10, 16);
    ctx.fillStyle = "#333"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(at, W - tw - 5, H - 8);
    try { return cv.toDataURL("image/jpeg", 0.82); } catch (e) { return null; }
  }
  // The third page of a car's package: its route map, then the houses in order (numbers match the pins).
  function mapPage({ title, date, driver, phone, stops, img }) {
    return `<section class="ds-page dm">
      ${sheetHead(title, date, `${driver || phone ? `<p>Driver: <b>${esc([driver, phone].filter(Boolean).join(" · "))}</b></p>` : ""}
          <p><b>${stops.length}</b> ${stops.length === 1 ? "stop" : "stops"}${stops.length ? ` · ${esc(stopSpan(stops))}` : ""}</p>`)}
      ${img ? `<img class="dm-map" src="${img}" alt="">` : `<p class="ds-empty">${stops.length ? "The map couldn't load. Print again with an internet connection." : "No stops yet."}</p>`}
      ${stops.length ? `<ol class="dm-list">${stops.map((x, i) => `<li><span class="dm-n">${i + 1}</span><span class="dm-t">${esc(x.time)}</span><span class="dm-w"><b>${esc(x.name)}</b> · ${esc(x.area || "")}${x.pin ? "" : " <em>(no pin: area centre)</em>"}</span></li>`).join("")}</ol>` : ""}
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
  const stopSpan = (stops) => {
    if (!stops.length) return "";
    const a = stops[0].time.split(" to ")[0], z = stops[stops.length - 1].time.split(" to ").pop();
    return a === z ? a : `${a} to ${z}`;
  };
  // The front sheet of a car's package: the car, its areas and crew, rows for expenses, and the money
  // at the end. Printed before the car's stops sheet.
  function carFront({ title, date, crew, driver, phone, stops }) {
    const areas = [...new Set(stops.map((x) => x.area).filter(Boolean))];
    const ppl = [{ name: driver || "", role: ["Driver", crew?.driver_role].filter(Boolean).join(" · ") }].concat(crew?.people || [], Array(4).fill({})).slice(0, 5);
    const blank = `<span class="df-blank"></span>`;
    return `<section class="ds-page df">
      ${sheetHead(title, date, `${driver || phone ? `<p>Driver: <b>${esc([driver, phone].filter(Boolean).join(" · "))}</b></p>` : ""}
          <p><b>${stops.length}</b> ${stops.length === 1 ? "stop" : "stops"}${stops.length ? ` · ${esc(stopSpan(stops))}` : ""}</p>`)}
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

  window.Santa = { cfg, sb, demo: !!demo, publicConfig, toMin, fromMin, clock, slotLabel, normPhone, waNumber, waLink, driverText, waPreview, driverSheet, routeMap, mapPage, downloadPdfs, copyText, sheetPanel, allCarsPanel, showPages, crewForm, readCrew, fillCrew, carFront, km, esc, mapsUrl, navUrl, parseMapsLink, isShortMapsLink, pinPicker };
})();
