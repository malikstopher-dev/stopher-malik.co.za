/* Boma staff register - website. Prepared by Christopher. */
"use strict";

const CFG = window.BOMA_DB || {};
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const todaySA = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const dow = (d) => new Date(d + "T00:00:00Z").getUTCDay();             // 0 Sun .. 6 Sat
const monday = (d) => addDays(d, -((dow(d) + 6) % 7));
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const nice = (d, o = {}) => new Date(d + "T00:00:00Z").toLocaleDateString("en-ZA", {day: "numeric", month: "short", year: "numeric", timeZone: "UTC", ...o});
const longDay = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-ZA", {weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC"});
const monthStart = (d) => d.slice(0, 8) + "01";
const monthEnd = (d) => { const [y, m] = d.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const range = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };

const CODES = [["P", "Present"], ["L", "Late"], ["A", "Absent"], ["S", "Sick"], ["LV", "Leave"], ["O", "Off"]];
const WORD = Object.fromEntries(CODES);
const SECTIONS = ["Main Bar", "Bus Bar", "Bisou", "Kitchen", "Pizza", "Scullery", "Waiters", "Security", "Maintenance", "Braai Box", "Management", "Other"];

const S = {me: null, admin: false, name: "", staff: [], marks: new Map(), day: todaySA(), view: "week", from: monday(todaySA()),
           sumFrom: monday(todaySA()), sumTo: addDays(monday(todaySA()), 6), section: "", q: "", sq: "", showLeft: false, payFrom: monday(todaySA()), set: null, adj: [], roster: new Map(), rosFrom: monday(todaySA())};
let db = null, timer = null;
const key = (id, d) => id + "|" + d;

// ------------------------------------------------------------------ data
async function all(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const {data, error} = await build().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
async function loadStaff() {
  S.staff = (await all(() => db.from("staff").select("*").order("sort").order("id"))).map((p) => ({...p, id: +p.id, sort: +p.sort || 0}));
}
async function loadMarks(from, to) {
  const rows = await all(() => db.from("attendance").select("*").gte("day", from).lte("day", to));
  for (const k of [...S.marks.keys()]) { const d = k.split("|")[1]; if (d >= from && d <= to) S.marks.delete(k); }
  for (const r of rows) S.marks.set(key(+r.staff_id, String(r.day).slice(0, 10)), r);
}
const secOrder = (s) => { const i = SECTIONS.indexOf(s); return i < 0 ? 99 : i; };
function grouped(list) {
  const g = new Map();
  for (const p of [...list].sort((a, b) => secOrder(a.section) - secOrder(b.section) || a.section.localeCompare(b.section) || (a.sort - b.sort) || (a.id - b.id))) {
    if (!g.has(p.section)) g.set(p.section, []);
    g.get(p.section).push(p);
  }
  return g;
}
async function save(id, day, status, time, note, out) {
  const {data, error} = await db.rpc("set_attendance", {p_staff: id, p_day: day, p_status: status || "", p_time: time || "", p_note: note || "", p_time_out: out || ""});
  if (error) throw new Error(error.message);
  if (!status) S.marks.delete(key(id, day)); else S.marks.set(key(id, day), data);
}
function counts(ids, days) {
  const c = {P: 0, L: 0, A: 0, S: 0, LV: 0, O: 0, none: 0};
  for (const id of ids) for (const d of days) { const m = S.marks.get(key(id, d)); if (m) c[m.status]++; else c.none++; }
  c.in = c.P + c.L;
  return c;
}

// ------------------------------------------------------------------ screens
function show(html) { $("#main").innerHTML = html; }
function say(el, text, bad) { if (typeof el === "string") el = $(el); if (el) { el.textContent = text; el.className = "msg" + (bad ? " bad" : ""); } }
function route() {
  clearInterval(timer); timer = null;
  const page = (location.hash || "#today").slice(1);
  document.querySelectorAll("nav.menu a").forEach((a) => a.setAttribute("aria-current", a.getAttribute("href") === "#" + page ? "page" : "false"));
  ({today: pageToday, grid: pageGrid, summary: pageSummary, roster: pageRoster, pay: pagePay, staff: pageStaff}[page] || pageToday)().catch((e) => show(`<p class="msg bad">Something went wrong: ${esc(e.message)}</p>`));
}
// keep the screen fresh when someone else marks on another phone
function autoRefresh(fn) {
  timer = setInterval(() => { if (!document.hidden && !document.activeElement?.matches("input, select")) fn(); }, 60000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && db && S.me) route(); });

const hm = (t) => (t || "").slice(0, 5);
const inOut = (m) => hm(m.time_in) + (m.time_out ? "–" + hm(m.time_out) : "");
const chip = (code, label, n) => `<div class="chip ${code ? "c-" + code : ""}"><b>${n}</b><span>${esc(label)}</span></div>`;

// ---- shared: bottom sheet (phone) / dialog (computer) + toast with Undo
function sheet(html, onClose) {
  closeSheet();
  if ($("#toast")) $("#toast").className = "";
  const bg = document.createElement("div"); bg.className = "sheet-bg";
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  bg._onClose = onClose || null;
  document.body.append(bg); document.body.classList.add("noscroll");
  bg.addEventListener("click", (e) => { if (e.target === bg) closeSheet(); });
  const el = $(".sheet", bg);
  el.querySelectorAll("[data-close]").forEach((b) => b.onclick = closeSheet);
  requestAnimationFrame(() => bg.classList.add("on"));
  return el;
}
function closeSheet() {
  document.querySelectorAll(".sheet-bg").forEach((x) => { x.remove(); if (x._onClose) try { x._onClose(); } catch (e) {} });
  document.body.classList.remove("noscroll");
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
let toastT = null;
function toast(text, undo) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.innerHTML = `<span>${esc(text)}</span>${undo ? `<button class="link" id="undo">Undo</button>` : ""}`;
  t.className = "on"; clearTimeout(toastT); toastT = setTimeout(() => { t.className = ""; }, 5000);
  if (undo) $("#undo", t).onclick = async () => { t.className = ""; try { await undo(); toast("Undone"); } catch (e) { toast("Could not undo: " + e.message); } };
}
const nowSA = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(11, 16);
const initials = (n) => { const w = String(n).trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).replace(/^./, (c) => c.toUpperCase()); };
const sub = (p) => p.position || p.section;

// ---- extras and deductions (managers type every case; nothing is worked out for them)
const KINDS = [["overtime", "Overtime"], ["double", "Double shift"], ["extra", "Extra pay"], ["late", "Late deduction"], ["absent", "Absence deduction"], ["deduct", "Other deduction"]];
const KIND = Object.fromEntries(KINDS);
const MINUS = ["late", "absent", "deduct"];
const money = (n) => (n < 0 ? "−" : "") + R(Math.abs(n));
async function loadAdj(from, to) {
  const rows = await all(() => db.from("pay_adjustments").select("*").gte("day", from).lte("day", to).order("id"));
  S.adj = S.adj.filter((r) => r.day < from || r.day > to).concat(rows.map((r) => ({...r, id: +r.id, staff_id: +r.staff_id, day: String(r.day).slice(0, 10),
    amount: +r.amount, hours: r.hours == null ? null : +r.hours, rate: r.rate == null ? null : +r.rate})));
}
const adjFor = (id, days) => S.adj.filter((r) => r.staff_id === id && days.includes(r.day)).sort((x, y) => x.day.localeCompare(y.day) || x.id - y.id);
function payOf(p, days) {
  const c = counts([p.id], days), pd = paidCodes().reduce((n, k) => n + c[k], 0);
  const rate = p.daily_rate == null ? null : +p.daily_rate, list = adjFor(p.id, days);
  const sum = (ks) => list.filter((r) => ks.includes(r.kind)).reduce((n, r) => n + r.amount, 0);
  const base = (rate || 0) * pd, ot = sum(["overtime"]), dbl = sum(["double"]), extra = sum(["extra"]), ded = sum(MINUS);
  return {p, c, paidDays: pd, rate, base, ot, dbl, extra, ded, list,
    otHours: list.filter((r) => r.kind === "overtime").reduce((n, r) => n + (r.hours || 0), 0), dblN: list.filter((r) => r.kind === "double").length,
    pay: rate == null && !list.length ? null : base + ot + dbl + extra + ded, notMarked: counts([p.id], days.filter((d) => d <= todaySA())).none};
}

// ---- PERSON CARD: tap a name. "Pay" = money earned this week; "Day" = status, times, note, extras for one day
async function openCard(id, day, tab, after) {
  const a = monday(day);
  const C = {id, day, tab, a, after: after || (() => {})};
  const el = sheet(`<p class="msg">Loading…</p>`, () => C.after());
  el.classList.add("pcard");
  try { await Promise.all([loadMarks(a, addDays(a, 6)), loadAdj(a, addDays(a, 6)), loadRoster(a, addDays(a, 6)), S.set ? null : loadSettings()]); }
  catch (e) { el.innerHTML = `<p class="msg bad">Could not load: ${esc(e.message)}</p>`; return; }
  drawCard(el, C);
}
function drawCard(el, C) {
  const p = S.staff.find((x) => x.id === C.id), b = addDays(C.a, 6), days = range(C.a, b), r = payOf(p, days);
  const m = S.marks.get(key(p.id, C.day)) || {}, top = el.scrollTop;
  const line = (label, sub2, amt, cls = "") => `<div class="bl ${cls}"><span>${label}${sub2 ? `<small>${sub2}</small>` : ""}</span><b>${amt}</b></div>`;
  const adjList = (list, showDay) => list.length ? `<div class="adjs">${list.map((x) => `<div class="adj">
      <span class="k ${MINUS.includes(x.kind) ? "neg" : "pos"}">${esc(KIND[x.kind])}</span>
      <span class="d">${showDay ? esc(DAYS[dow(x.day)]) + " " + (+x.day.slice(8)) + " · " : ""}${x.kind === "overtime" && x.hours ? `${x.hours} h × ${R(x.rate || 0)}` : ""}${x.note ? (x.kind === "overtime" && x.hours ? " · " : "") + esc(x.note) : ""}</span>
      <b class="${x.amount < 0 ? "neg" : ""}">${money(x.amount)}</b>
      <button class="rm" data-rm="${x.id}" aria-label="Remove">Remove</button></div>`).join("")}</div>` : `<p class="msg">None yet.</p>`;
  const weekFlags = days.flatMap((d) => flagsFor(p, d).map((f) => ({...f, d})));
  const flagList = (list, showDay) => list.length ? `<div class="flags">${list.map((f) => `<div class="fl f-${f.k}"><span>${showDay ? `<b>${esc(DAYS[dow(f.d)])} ${+f.d.slice(8)}</b> · ` : ""}${esc(f.t)}</span>${f.fix ? `<button class="btn sm" data-fix="${f.fix}" data-fd="${f.d}" data-ft="${esc(f.t)}">${f.fix === "extra" ? "Add pay" : "Add deduction"}</button>` : ""}</div>`).join("")}</div>` : `<p class="msg ok">All in line with the roster.</p>`;
  const head = `<div class="sh-hd"><div class="who2"><span class="av big">${esc(initials(p.name))}</span><div><b>${esc(p.name)}</b><small>${esc(p.position || "")} · ${esc(p.section)}</small></div></div><button class="x" data-close aria-label="Close">×</button></div>
    <div class="tabs"><button class="tab" data-tab="pay" aria-pressed="${C.tab === "pay"}">Pay this week</button><button class="tab" data-tab="day" aria-pressed="${C.tab === "day"}">${esc(DAYS[dow(C.day)])} ${+C.day.slice(8)} ${esc(nice(C.day, {day: undefined, year: undefined}))}</button></div>`;
  const pay = `
    <div class="wnav"><button class="iconbtn sm" data-wk="-7" aria-label="Week before">‹</button><span>${esc(nice(C.a, {year: undefined}))} – ${esc(nice(b))}</span><button class="iconbtn sm" data-wk="7" aria-label="Week after">›</button></div>
    <div class="earned"><span>Money earned this week</span><b>${r.pay == null ? "Add a daily rate" : money(r.pay)}</b></div>
    <div class="brk">
      ${line("Days worked", `${r.paidDays} day${r.paidDays === 1 ? "" : "s"} × ${r.rate == null ? "no rate yet" : R(r.rate)}`, R(r.base))}
      ${r.ot ? line("Overtime", `${r.otHours} hours`, "+" + R(r.ot)) : ""}
      ${r.dbl ? line("Double shifts", `${r.dblN}`, "+" + R(r.dbl)) : ""}
      ${r.extra ? line("Extra pay", "", "+" + R(r.extra)) : ""}
      ${r.ded ? line("Deductions", "", money(r.ded), "neg") : ""}
      ${line("Total", "", r.pay == null ? "—" : money(r.pay), "tot")}
    </div>
    <div class="rates">
      <div><span class="lbl">Daily rate</span><div class="rin"><span>R</span><input id="c-rate" type="number" inputmode="decimal" min="0" step="0.01" value="${r.rate == null ? "" : r.rate}" placeholder="e.g. 250"></div></div>
      <div><span class="lbl">Overtime per hour</span><div class="rin"><span>R</span><input id="c-otr" type="number" inputmode="decimal" min="0" step="0.01" value="${p.overtime_rate == null ? "" : +p.overtime_rate}" placeholder="e.g. 40"></div></div>
    </div>
    <h4>Roster check</h4>
    ${days.some((d) => S.roster.has(key(p.id, d))) ? flagList(weekFlags, true) : `<p class="msg">No roster for this week.</p>`}
    <h4>Days</h4>
    <div class="wk">${days.map((d) => { const mm = S.marks.get(key(p.id, d)), s = adjFor(p.id, [d]).reduce((n, x) => n + x.amount, 0);
      return `<button class="wkday ${d === todaySA() ? "today" : ""}" data-day="${d}"><span class="dn">${esc(DAYS[dow(d)])} <small>${+d.slice(8)}</small></span>
        <span class="pill ${mm ? "c-" + mm.status : "none"}">${mm ? esc(WORD[mm.status]) : "Not marked"}</span><span class="t">${shiftChip(S.roster.get(key(p.id, d)))}${mm && (mm.time_in || mm.time_out) ? " " + esc(inOut(mm)) : ""}${flagsFor(p, d).length ? ' <span class="dot" title="Roster check">!</span>' : ""}</span>
        <span class="amt ${s < 0 ? "neg" : ""}">${s ? (s > 0 ? "+" : "") + money(s) : ""}</span><span class="chev" aria-hidden="true">›</span></button>`; }).join("")}</div>
    <h4>Extras and deductions this week</h4>
    ${adjList(r.list, true)}
    <div id="adjbox"><button class="btn wide" id="addadj">+ Overtime, double shift, extra pay or deduction</button></div>`;
  const dayList = adjFor(p.id, [C.day]);
  const dayTab = `
    <div class="wnav"><button class="iconbtn sm" data-dd="-1" aria-label="Day before">‹</button><span>${esc(longDay(C.day))}</span><button class="iconbtn sm" data-dd="1" aria-label="Day after">›</button></div>
    ${(() => { const rr = S.roster.get(key(p.id, C.day));
      return `<div class="rosline"><span class="lbl">Rostered</span>${rr ? shiftChip(rr) + (rr.note ? ` <small class="muted">${esc(rr.note)}</small>` : "") : `<span class="muted">Not on the roster</span>`} <button class="link small" id="chgros">Change</button></div>`; })()}
    <span class="lbl">Status <small class="muted">tap to change</small></span>
    <div class="codes big">${CODES.map(([c, w]) => `<button class="code ${m.status === c ? "c-" + c : ""}" data-c="${c}" aria-pressed="${m.status === c}">${w}</button>`).join("")}</div>
    <div class="times">
      <div><span class="lbl">Time in</span><div class="tw"><input type="time" id="tin" value="${esc(hm(m.time_in))}"><button class="btn" data-now="tin">Now</button></div></div>
      <div><span class="lbl">Time out</span><div class="tw"><input type="time" id="tout" value="${esc(hm(m.time_out))}"><button class="btn" data-now="tout">Now</button></div></div>
    </div>
    <div><span class="lbl">Note</span><input id="note" value="${esc(m.note || "")}" placeholder="e.g. sick note, swapped shift"></div>
    ${m.status === "P" || m.status === "L" ? `<div><span class="lbl">Shift worked</span><div class="segs">${SHIFTS.filter(([k]) => k !== "O").map(([k, n, t]) => { const w = workedShift(m, S.roster.get(key(p.id, C.day))); return `<button class="seg" data-ws="${k}" aria-pressed="${w === k}">${n} <small>${t}</small></button>`; }).join("")}</div></div>` : ""}
    <p class="msg" id="shmsg">${m.status ? "Changes save by themselves." : "Tap a status to mark this day."}</p>
    ${S.roster.has(key(p.id, C.day)) && m.status ? `<h4>Roster check</h4>${flagList(flagsFor(p, C.day).map((f) => ({...f, d: C.day})), false)}` : ""}
    <h4>Extras and deductions this day</h4>
    ${adjList(dayList, false)}
    <div id="adjbox"><button class="btn wide" id="addadj">+ Overtime, double shift, extra pay or deduction</button></div>
    ${m.status ? `<button class="btn ghost wide" id="clr">Clear this day (not marked)</button>` : ""}`;
  el.innerHTML = head + (C.tab === "pay" ? pay : dayTab);
  el.scrollTop = top;
  el.querySelectorAll("[data-close]").forEach((x) => x.onclick = closeSheet);
  el.querySelectorAll("[data-tab]").forEach((x) => x.onclick = () => { C.tab = x.dataset.tab; el.scrollTop = 0; drawCard(el, C); });
  const reload = async () => { const bb = addDays(C.a, 6); await Promise.all([loadMarks(C.a, bb), loadAdj(C.a, bb), loadRoster(C.a, bb)]); drawCard(el, C); };
  el.querySelectorAll("[data-wk]").forEach((x) => x.onclick = async () => { C.a = addDays(C.a, +x.dataset.wk); C.day = addDays(C.day, +x.dataset.wk); await reload(); });
  el.querySelectorAll("[data-dd]").forEach((x) => x.onclick = async () => { C.day = addDays(C.day, +x.dataset.dd); const na = monday(C.day); if (na !== C.a) { C.a = na; await reload(); } else drawCard(el, C); });
  el.querySelectorAll(".wkday").forEach((x) => x.onclick = () => { C.day = x.dataset.day; C.tab = "day"; el.scrollTop = 0; drawCard(el, C); });
  el.querySelectorAll("[data-rm]").forEach((x) => x.onclick = async () => {
    if (!x.dataset.sure) { x.dataset.sure = "1"; x.textContent = "Tap to remove"; x.classList.add("sure"); return; }
    const row = S.adj.find((y) => y.id === +x.dataset.rm);
    const {error} = await db.from("pay_adjustments").delete().eq("id", row.id);
    if (error) return toast("Not removed: " + error.message);
    await loadAdj(C.a, addDays(C.a, 6)); drawCard(el, C);
    toast(`${KIND[row.kind]} removed`, async () => { const {id: _i, created_at: _c, created_by: _b, ...back} = row; const r2 = await db.from("pay_adjustments").insert(back); if (r2.error) throw new Error(r2.error.message); await loadAdj(C.a, addDays(C.a, 6)); drawCard(el, C); });
  });
  $("#addadj", el).onclick = () => adjForm(el, C, p, C.tab === "day" ? C.day : null);
  const saveRate = (sel, field, label) => { const inp = $(sel, el); if (!inp) return; inp.onchange = async () => {
    const v = inp.value.trim() === "" ? null : Math.round(+inp.value * 100) / 100;
    if (v != null && !(v >= 0)) return toast("Type an amount like 250");
    const was = p[field], {error} = await db.from("staff").update({[field]: v}).eq("id", p.id);
    if (error) return toast("Not saved: " + error.message);
    p[field] = v; drawCard(el, C); toast(`${label}: ${v == null ? "removed" : R(v)}`);
    void was;
  }; };
  saveRate("#c-rate", "daily_rate", "Daily rate"); saveRate("#c-otr", "overtime_rate", "Overtime per hour");
  el.querySelectorAll("[data-fix]").forEach((x) => x.onclick = () => adjForm(el, C, p, C.tab === "day" ? C.day : null, {kind: x.dataset.fix, day: x.dataset.fd, note: x.dataset.ft}));
  if ($("#chgros", el)) $("#chgros", el).onclick = () => editShift(p.id, C.day, () => openCard(p.id, C.day, "day", C.after));
  el.querySelectorAll("[data-ws]").forEach((x) => x.onclick = async () => {
    const {error} = await db.from("attendance").update({shift_worked: x.dataset.ws}).eq("staff_id", p.id).eq("day", C.day);
    if (error) return toast("Not saved: " + error.message);
    const mm = S.marks.get(key(p.id, C.day)); if (mm) mm.shift_worked = x.dataset.ws;
    drawCard(el, C); toast(`${p.name}: worked ${SH[x.dataset.ws].n.toLowerCase()} shift`);
  });
  if (C.tab === "day") {
    const cur = () => S.marks.get(key(p.id, C.day)) || {};
    const put = async (status, msg) => {
      const prev = {...cur()};
      say($("#shmsg", el), "Saving…");
      try {
        await save(p.id, C.day, status, $("#tin", el).value, $("#note", el).value, $("#tout", el).value);
        drawCard(el, C); toast(msg || `${p.name}: ${status ? WORD[status] : "not marked"}`, () => restore(p.id, C.day, prev, () => drawCard(el, C)));
      } catch (e) { say($("#shmsg", el), "Not saved: " + e.message, true); }
    };
    el.querySelectorAll(".code").forEach((x) => x.onclick = () => {
      const c = x.dataset.c;
      if (cur().status === c) return toast(`Already ${WORD[c]}`);
      if (c === "L" && !$("#tin", el).value && C.day === todaySA()) $("#tin", el).value = nowSA();
      put(c);
    });
    const saveExtra = () => { if (!cur().status) return say($("#shmsg", el), "Tap a status first (Present, Late, …), then the time and note save.", true); put(cur().status, `${p.name}: saved`); };
    el.querySelectorAll("[data-now]").forEach((x) => x.onclick = () => { $("#" + x.dataset.now, el).value = nowSA(); saveExtra(); });
    ["#tin", "#tout", "#note"].forEach((s) => $(s, el).onchange = saveExtra);
    if ($("#clr", el)) $("#clr", el).onclick = (e) => {
      const btn = e.target;
      if (!btn.dataset.sure) { btn.dataset.sure = "1"; btn.textContent = "Tap again to clear this day"; btn.classList.add("dark"); return; }
      put("", `${p.name}: day cleared`);
    };
  }
}
function adjForm(el, C, p, fixedDay, preset) {
  const days = range(C.a, addDays(C.a, 6)), box = $("#adjbox", el);
  let kind = preset ? preset.kind : "overtime";
  if (preset && preset.day && !fixedDay) C.day = preset.day;
  const draw = () => {
    const amtDefault = kind === "double" && p.daily_rate != null ? +p.daily_rate : "";
    box.innerHTML = `<div class="adjform">
      <div class="kinds">${KINDS.map(([k, w]) => `<button class="seg ${MINUS.includes(k) ? "neg" : ""}" data-k="${k}" aria-pressed="${k === kind}">${w}</button>`).join("")}</div>
      ${fixedDay ? "" : `<div><span class="lbl">Day</span><select id="a-day">${days.map((d) => `<option value="${d}" ${d === C.day ? "selected" : ""}>${esc(longDay(d))}</option>`).join("")}</select></div>`}
      ${kind === "overtime" ? `<div class="times"><div><span class="lbl">Hours</span><input id="a-h" type="number" inputmode="decimal" min="0" step="0.25" placeholder="e.g. 2"></div>
        <div><span class="lbl">Rand per hour</span><input id="a-r" type="number" inputmode="decimal" min="0" step="0.01" value="${p.overtime_rate == null ? "" : +p.overtime_rate}" placeholder="e.g. 40"></div></div>`
        : `<div><span class="lbl">${MINUS.includes(kind) ? "Amount to take off (R)" : "Amount (R)"}</span><input id="a-amt" type="number" inputmode="decimal" min="0" step="0.01" value="${amtDefault}" placeholder="e.g. 50"></div>`}
      <div><span class="lbl">Reason / note</span><input id="a-note" value="${esc(preset && preset.note && preset.kind === kind ? preset.note : "")}" placeholder="${kind === "late" ? "e.g. 45 min late" : kind === "absent" ? "e.g. no show, no call" : kind === "double" ? "e.g. covered night shift" : "e.g. stayed for function"}"></div>
      <p class="msg" id="a-msg">${kind === "overtime" ? "Money = hours × rand per hour." : ""}</p>
      <div class="sh-ft"><button class="btn ghost" id="a-cancel">Cancel</button><button class="btn dark" id="a-add">Add</button></div></div>`;
    box.querySelectorAll("[data-k]").forEach((x) => x.onclick = () => { kind = x.dataset.k; draw(); });
    const live = () => { const h = +($("#a-h", box)?.value || 0), rr = +($("#a-r", box)?.value || 0); if (kind === "overtime") say($("#a-msg", box), h && rr ? `= ${R(h * rr)}` : "Money = hours × rand per hour."); };
    box.querySelectorAll("input").forEach((x) => x.oninput = live);
    $("#a-cancel", box).onclick = () => { box.innerHTML = `<button class="btn wide" id="addadj">+ Overtime, double shift, extra pay or deduction</button>`; $("#addadj", el).onclick = () => adjForm(el, C, p, fixedDay); };
    $("#a-add", box).onclick = async () => {
      const day = fixedDay || $("#a-day", box).value, note = $("#a-note", box).value.trim() || null;
      let row;
      if (kind === "overtime") {
        const h = +$("#a-h", box).value, rr = +$("#a-r", box).value;
        if (!(h > 0) || !(rr > 0)) return say($("#a-msg", box), "Type the hours and the rand per hour.", true);
        row = {staff_id: p.id, day, kind, hours: h, rate: rr, amount: Math.round(h * rr * 100) / 100, note};
      } else {
        const v = +$("#a-amt", box).value;
        if (!(v > 0)) return say($("#a-msg", box), "Type the amount in rand.", true);
        row = {staff_id: p.id, day, kind, amount: (MINUS.includes(kind) ? -1 : 1) * Math.round(v * 100) / 100, note};
      }
      $("#a-add", box).disabled = true; say($("#a-msg", box), "Saving…");
      const {error} = await db.from("pay_adjustments").insert(row);
      if (error) { $("#a-add", box).disabled = false; return say($("#a-msg", box), "Not saved: " + error.message, true); }
      if (kind === "overtime" && p.overtime_rate == null) { const u = await db.from("staff").update({overtime_rate: row.rate}).eq("id", p.id); if (!u.error) p.overtime_rate = row.rate; }
      await loadAdj(C.a, addDays(C.a, 6)); drawCard(el, C);
      toast(`${p.name}: ${KIND[kind]} ${money(row.amount)}`);
    };
  };
  draw();
  setTimeout(() => box.scrollIntoView({block: "nearest", behavior: "smooth"}), 30);
}
// put a day back the way it was (Undo)
async function restore(id, day, prev, after) {
  await save(id, day, prev.status || "", hm(prev.time_in), prev.note || "", hm(prev.time_out));
  after();
}
// older callers: open the card on the day tab
function editDay(id, day, after) { return openCard(id, day, "day", after); }

// ---- ROSTER (planned shift per day) + checks against what really happened
const SHIFTS = [["M", "Morning", "09:00–17:30"], ["S", "Second", "13:00–Late"], ["F", "Full day", "09:00–Late"], ["O", "Off", "Day off"]];
const SH = Object.fromEntries(SHIFTS.map(([k, n, t]) => [k, {n, t}]));
const START = {M: "09:00", F: "09:00", S: "13:00"};
async function loadRoster(from, to) {
  const rows = await all(() => db.from("roster").select("*").gte("day", from).lte("day", to));
  for (const k of [...S.roster.keys()]) { const d = k.split("|")[1]; if (d >= from && d <= to) S.roster.delete(k); }
  for (const r of rows) S.roster.set(key(+r.staff_id, String(r.day).slice(0, 10)), r);
}
const mins = (t) => { const [h, m] = hm(t).split(":").map(Number); return h * 60 + m; };
// what shift did they really work? manager's choice first, else from the time in, else as rostered
function workedShift(m, r) {
  if (m.shift_worked) return m.shift_worked;
  if (m.time_in && r && r.shift !== "O") { const t = mins(m.time_in); if (r.shift === "S" && t < 12 * 60) return "M"; if (r.shift !== "S" && t >= 12 * 60) return "S"; }
  return r && r.shift !== "O" ? r.shift : null;
}
// checks for one person on one day: absent from a rostered shift, worked on a day off, wrong shift, late
function flagsFor(p, d) {
  const r = S.roster.get(key(p.id, d)), m = S.marks.get(key(p.id, d)), out = [];
  if (!r || !m) return out;
  const on = r.shift !== "O", came = m.status === "P" || m.status === "L";
  if (on && m.status === "A") out.push({k: "absent", t: `Absent from ${SH[r.shift].n.toLowerCase()} shift`, fix: "absent"});
  if (!on && came) out.push({k: "offworked", t: "Worked on a day off", fix: "extra"});
  if (on && came) {
    const w = workedShift(m, r);
    if (w && w !== r.shift && !(r.shift === "F")) out.push({k: "wrong", t: `${SH[w].n} shift instead of ${SH[r.shift].n.toLowerCase()}`});
    const st = START[w || r.shift], late = m.time_in && st ? mins(m.time_in) - mins(st) : 0;
    if (late > 5) out.push({k: "late", t: `Late ${late} min (in ${hm(m.time_in)}, starts ${st})`, fix: "late"});
    else if (m.status === "L") out.push({k: "late", t: "Marked late", fix: "late"});
  }
  return out;
}
const FLAGWORD = {absent: "Absent from shift", offworked: "Worked day off", wrong: "Wrong shift", late: "Late"};
function flagCounts(ids, days) {
  const c = {absent: 0, offworked: 0, wrong: 0, late: 0, rostered: 0};
  for (const id of ids) { const p = S.staff.find((x) => x.id === id); for (const d of days) {
    const r = S.roster.get(key(id, d)); if (r && r.shift !== "O") c.rostered++;
    for (const f of flagsFor(p, d)) c[f.k]++; } }
  return c;
}
const shiftChip = (r) => r ? `<span class="shchip s-${r.shift}" title="${esc(r.note || "")}">${esc(SH[r.shift].n)}${r.shift === "O" ? "" : " " + esc(SH[r.shift].t)}</span>` : "";
const flagTags = (fl) => fl.map((f) => `<span class="flag f-${f.k}">${esc(f.t)}</span>`).join("");

// ---- ROSTER PAGE (managers plan and change shifts)
async function pageRoster() {
  show(`<p class="msg">Loading…</p>`);
  const a = monday(S.rosFrom);
  await Promise.all([loadStaff(), loadRoster(a, addDays(a, 6))]);
  drawRoster();
}
function drawRoster() {
  const a = monday(S.rosFrom), b = addDays(a, 6), days = range(a, b), today = todaySA();
  const people = S.staff.filter((p) => p.active || days.some((d) => S.roster.has(key(p.id, d))));
  const any = days.some((d) => people.some((p) => S.roster.has(key(p.id, d))));
  show(`
    <div class="daybar">
      <button class="iconbtn" id="prev" aria-label="Week before">‹</button>
      <label class="daypick"><span class="dname">${esc(nice(a, {year: undefined}))} – ${esc(nice(b))}</span><span class="dsub">Roster week Monday to Sunday · tap to pick</span><input type="date" id="from" value="${a}" aria-label="Week of"></label>
      <button class="iconbtn" id="next" aria-label="Week after">›</button>
    </div>
    <p class="msg">Tap a square to set the shift. ${SHIFTS.map(([k, n, t]) => `<span class="shchip s-${k}">${n}${k === "O" ? "" : " " + t}</span>`).join(" ")}</p>
    ${any ? `<p><button class="btn" id="copy">Copy this week to next week</button></p>` : `<p class="note">No roster for this week yet. Tap squares to add shifts, or go back a week and copy it forward.</p>`}
    <div class="scroll"><table class="grid roster">
      <thead><tr><th class="nm">Name</th>${days.map((d) => `<th class="${d === today ? "today" : ""}">${DAYS[dow(d)]}<br>${+d.slice(8)}</th>`).join("")}</tr></thead>
      <tbody>${[...grouped(people)].map(([sec, list]) => `<tr class="sec"><td class="nm">${esc(sec)}</td><td colspan="7"></td></tr>` + list.map((p) => `<tr><td class="nm">${esc(p.name)}</td>${days.map((d) => { const r = S.roster.get(key(p.id, d));
        return `<td class="cell rc ${r ? "s-" + r.shift : ""}" data-id="${p.id}" data-d="${d}" title="${esc(r && r.note || "")}">${r ? (r.shift === "M" ? "AM" : r.shift === "S" ? "PM" : r.shift === "F" ? "Full" : "Off") + (r.note ? "*" : "") : ""}</td>`; }).join("")}</tr>`).join("")).join("")}
        <tr class="sec"><td class="nm">On duty</td>${days.map((d) => `<td>${people.filter((p) => { const r = S.roster.get(key(p.id, d)); return r && r.shift !== "O"; }).length}</td>`).join("")}</tr>
      </tbody></table></div>`);
  $("#from").onchange = (e) => { if (e.target.value) { S.rosFrom = monday(e.target.value); pageRoster(); } };
  $("#prev").onclick = () => { S.rosFrom = addDays(a, -7); pageRoster(); };
  $("#next").onclick = () => { S.rosFrom = addDays(a, 7); pageRoster(); };
  if ($("#copy")) $("#copy").onclick = async (e) => {
    const btn = e.target;
    if (!btn.dataset.sure) { btn.dataset.sure = "1"; btn.textContent = "Tap again: copy to next week (replaces next week's shifts)"; btn.classList.add("dark"); return; }
    btn.disabled = true; btn.textContent = "Copying…";
    const rows = []; for (const p of people) for (const d of days) { const r = S.roster.get(key(p.id, d)); if (r) rows.push({staff_id: p.id, day: addDays(d, 7), shift: r.shift, note: r.note || null}); }
    const {error} = await db.from("roster").upsert(rows, {onConflict: "staff_id,day"});
    if (error) { btn.disabled = false; return toast("Not copied: " + error.message); }
    S.rosFrom = addDays(a, 7); toast(`${rows.length} shifts copied to next week`); pageRoster();
  };
  document.querySelectorAll("td.rc").forEach((td) => td.onclick = () => editShift(+td.dataset.id, td.dataset.d, drawRoster));
}
function editShift(id, day, after) {
  const p = S.staff.find((x) => x.id === id), r = S.roster.get(key(id, day)) || {};
  const el = sheet(`
    <div class="sh-hd"><div><b>${esc(p.name)}</b><small>Roster · ${esc(longDay(day))}</small></div><button class="x" data-close aria-label="Close">×</button></div>
    <div class="codes big two">${SHIFTS.map(([k, n, t]) => `<button class="code shbtn s-${k}" data-s="${k}" aria-pressed="${r.shift === k}"><b>${n}</b><small>${t}</small></button>`).join("")}</div>
    <div><span class="lbl">Note</span><input id="rnote" value="${esc(r.note || "")}" placeholder="e.g. stock count 08:00, event day"></div>
    <p class="msg" id="shmsg"></p>
    <div class="sh-ft">${r.shift ? `<button class="btn ghost" id="rclr">Remove from roster</button>` : `<button class="btn ghost" data-close>Cancel</button>`}</div>`);
  const put = async (shift) => {
    say($("#shmsg", el), "Saving…");
    const note = $("#rnote", el).value.trim() || null;
    const res = shift ? await db.from("roster").upsert({staff_id: id, day, shift, note}, {onConflict: "staff_id,day"}) : await db.from("roster").delete().eq("staff_id", id).eq("day", day);
    if (res.error) return say($("#shmsg", el), "Not saved: " + res.error.message, true);
    if (shift) S.roster.set(key(id, day), {staff_id: id, day, shift, note}); else S.roster.delete(key(id, day));
    closeSheet(); toast(`${p.name}: ${shift ? SH[shift].n : "removed from roster"}`); after();
  };
  el.querySelectorAll("[data-s]").forEach((x) => x.onclick = () => put(x.dataset.s));
  if ($("#rclr", el)) $("#rclr", el).onclick = () => put("");
}

// ---- TODAY (one day, one tap per person)
async function pageToday() {
  show(`<p class="msg">Loading…</p>`);
  await Promise.all([loadStaff(), loadMarks(S.day, S.day), loadRoster(S.day, S.day)]);
  drawToday();
  autoRefresh(async () => { if (document.querySelector(".sheet-bg")) return; await loadMarks(S.day, S.day); drawToday(true); });
}
function drawToday(quiet) {
  const day = S.day, isToday = day === todaySA();
  const people = S.staff.filter((p) => p.active || S.marks.has(key(p.id, day)));
  const c = counts(people.map((p) => p.id), [day]), done = people.length - c.none;
  const secs = [...grouped(people).keys()];
  if (S.section && !secs.includes(S.section)) S.section = "";
  const want = people.filter((p) => (!S.section || p.section === S.section) && (!S.q || p.name.toLowerCase().includes(S.q.toLowerCase())));
  const scrollY = window.scrollY;
  show(`
    <div class="daybar">
      <button class="iconbtn" id="prev" aria-label="Day before">‹</button>
      <label class="daypick"><span class="dname">${esc(longDay(day))}</span><span class="dsub">${isToday ? "Today · tap to pick another day" : "Tap to pick a day"}</span><input type="date" id="day" value="${day}" aria-label="Pick a day"></label>
      <button class="iconbtn" id="next" aria-label="Day after">›</button>
    </div>
    ${isToday ? "" : `<p><button class="btn wide" id="now">Back to today</button></p>`}
    <div class="progress"><div class="pbar"><i style="width:${people.length ? Math.round(done * 100 / people.length) : 0}%"></i></div><span>${done} of ${people.length} marked</span></div>
    <div class="chips">${chip("P", "Came in", c.in)}${chip("L", "Late", c.L)}${chip("A", "Absent", c.A)}${chip("S", "Sick", c.S)}${chip("LV", "Leave", c.LV)}${chip("O", "Off", c.O)}${chip("", "Not marked", c.none)}</div>
    <div class="filters">
      <div class="segs">${["", ...secs].map((s) => `<button class="seg" data-s="${esc(s)}" aria-pressed="${s === S.section}">${esc(s || "Everyone")}</button>`).join("")}</div>
      <input type="search" id="q" value="${esc(S.q)}" placeholder="Find a name" aria-label="Find a name">
    </div>
    ${(() => { const offs = people.filter((p) => !S.marks.has(key(p.id, day)) && S.roster.get(key(p.id, day))?.shift === "O").length;
      return offs ? `<p><button class="btn wide" id="offs">Mark the ${offs} rostered off as Off</button></p>` : ""; })()}
    ${c.none ? `<p><button class="btn wide" id="rest">Mark the ${c.none} not marked as Present</button></p>` : ""}
    ${[...grouped(want)].map(([sec, list]) => { const sc = counts(list.map((p) => p.id), [day]);
      return `<section class="card"><div class="hd"><div><h2>${esc(sec)}</h2><span class="meta">${sc.in} of ${list.length} came in</span></div>
        ${sc.none ? `<button class="btn sm" data-allin="${esc(sec)}">All ${sc.none} Present</button>` : `<span class="done">✓ All marked</span>`}</div>
      <div class="bd">${list.map(personRow).join("")}</div></section>`; }).join("") || `<p class="msg">Nobody found.</p>`}`);
  if (quiet) window.scrollTo(0, scrollY);
  $("#day").onchange = (e) => { if (e.target.value) { S.day = e.target.value; pageToday(); } };
  $("#prev").onclick = () => { S.day = addDays(S.day, -1); pageToday(); };
  $("#next").onclick = () => { S.day = addDays(S.day, 1); pageToday(); };
  if ($("#now")) $("#now").onclick = () => { S.day = todaySA(); pageToday(); };
  document.querySelectorAll(".seg").forEach((b) => b.onclick = () => { S.section = b.dataset.s; drawToday(); });
  $("#q").oninput = (e) => { S.q = e.target.value; const pos = e.target.selectionStart; drawToday(true); const q = $("#q"); q.focus(); q.setSelectionRange(pos, pos); };
  if ($("#rest")) $("#rest").onclick = async (e) => {
    const b = e.target;
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = `Tap again to mark ${c.none} people Present`; b.classList.add("dark"); return; }
    b.disabled = true; b.textContent = "Saving…";
    const {data, error} = await db.rpc("mark_rest", {p_day: day, p_status: "P"});
    if (error) { b.disabled = false; return toast("Not saved: " + error.message); }
    await loadMarks(day, day); drawToday(true); toast(`${data} marked Present`);
  };
  if ($("#offs")) $("#offs").onclick = async (e) => {
    const b = e.target, ids = people.filter((p) => !S.marks.has(key(p.id, day)) && S.roster.get(key(p.id, day))?.shift === "O").map((p) => p.id);
    b.disabled = true; b.textContent = "Saving…";
    try { for (const id of ids) await save(id, day, "O", "", "", ""); toast(`${ids.length} marked Off`, async () => { for (const id of ids) await save(id, day, "", "", "", ""); drawToday(true); }); }
    catch (err) { toast("Not saved: " + err.message); }
    drawToday(true);
  };
  document.querySelectorAll("[data-allin]").forEach((b) => b.onclick = async () => {
    const sec = b.dataset.allin, ids = want.filter((p) => p.section === sec && !S.marks.has(key(p.id, day)) && S.roster.get(key(p.id, day))?.shift !== "O").map((p) => p.id);
    if (!ids.length) return toast("Everyone left in this section is rostered off");
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = `Tap again: ${ids.length} Present`; b.classList.add("dark"); return; }
    b.disabled = true; b.textContent = "Saving…";
    try { for (const id of ids) await save(id, day, "P", "", "", ""); toast(`${sec}: ${ids.length} marked Present`, async () => { for (const id of ids) await save(id, day, "", "", "", ""); drawToday(true); }); }
    catch (e) { toast("Not saved: " + e.message); }
    drawToday(true);
  });
  document.querySelectorAll(".person").forEach(wirePerson);
}
function personRow(p) {
  const m = S.marks.get(key(p.id, S.day)) || {}, r = S.roster.get(key(p.id, S.day)), fl = flagsFor(p, S.day);
  const info = m.status ? [m.time_in && "In " + hm(m.time_in), m.time_out && "Out " + hm(m.time_out), m.note].filter(Boolean).join(" · ") : "";
  return `<div class="person ${fl.length ? "flagged" : ""}" data-id="${p.id}">
    <div class="who-wrap">
      <button class="who-btn" data-card aria-label="Pay and details for ${esc(p.name)}">
        <span class="av ${m.status ? "c-" + m.status : ""}">${esc(m.status || initials(p.name))}</span>
        <span class="nm"><b>${esc(p.name)} <span class="paylink">Pay ›</span></b><small>${esc(sub(p))}${p.active ? "" : " · left"}</small></span>
      </button>
      <div class="meta2">${shiftChip(r)}${flagTags(fl)}<button class="link small" data-edit>${info ? esc(info) + " · edit" : "Time / note / extras"}</button></div>
    </div>
    <div class="codes">${CODES.map(([c, w]) => `<button class="code ${m.status === c ? "c-" + c : ""}" data-c="${c}" aria-pressed="${m.status === c}">${w}</button>`).join("")}</div>
  </div>`;
}
function wirePerson(row) {
  const id = +row.dataset.id;
  row.querySelectorAll(".code").forEach((b) => b.onclick = async () => {
    const day = S.day, prev = {...(S.marks.get(key(id, day)) || {})}, code = b.dataset.c;   // tap another status to change it; clear is in the day card
    if (prev.status === code) return toast(`Already ${WORD[code]}. Tap another status to change it.`);
    let tin = hm(prev.time_in);
    if (code === "L" && !tin && day === todaySA()) tin = nowSA();
    row.classList.add("busy");
    try {
      await save(id, day, code, code ? tin : "", code ? prev.note || "" : "", code ? hm(prev.time_out) : "");
      const p = S.staff.find((x) => x.id === id);
      drawToday(true);
      toast(`${p.name}: ${code ? WORD[code] : "cleared"}`, () => restore(id, day, prev, () => drawToday(true)));
    } catch (e) { row.classList.remove("busy"); toast("Not saved: " + e.message); }
  });
  $("[data-edit]", row).onclick = () => openCard(id, S.day, "day", () => drawToday(true));
  $("[data-card]", row).onclick = () => openCard(id, S.day, "pay", () => drawToday(true));
}

// ---- WEEK / MONTH grid
function gridDays() {
  if (S.view === "week") { const a = monday(S.from); return range(a, addDays(a, 6)); }
  return range(monthStart(S.from), monthEnd(S.from));
}
async function pageGrid() {
  show(`<p class="msg">Loading…</p>`);
  const days = gridDays();
  await Promise.all([loadStaff(), loadMarks(days[0], days[days.length - 1]), loadRoster(days[0], days[days.length - 1])]);
  drawGrid();
  autoRefresh(async () => { if (document.querySelector(".sheet-bg")) return; const d = gridDays(); await loadMarks(d[0], d[d.length - 1]); drawGrid(true); });
}
function drawGrid(quiet) {
  const days = gridDays(), a = days[0], b = days[days.length - 1], today = todaySA();
  const people = S.staff.filter((p) => p.active || days.some((d) => S.marks.has(key(p.id, d))));
  const title = S.view === "week" ? `${nice(a, {year: undefined})} – ${nice(b)}` : new Date(a + "T00:00:00Z").toLocaleDateString("en-ZA", {month: "long", year: "numeric", timeZone: "UTC"});
  const tot = (ids) => { const c = counts(ids, days); return `<td class="tot c-P">${c.in}</td><td class="tot">${c.L || ""}</td><td class="tot">${c.A || ""}</td><td class="tot">${c.S || ""}</td><td class="tot">${c.LV || ""}</td><td class="tot">${c.O || ""}</td>`; };
  const ncol = days.length + 7, sx = $(".scroll")?.scrollLeft || 0, sy = window.scrollY;
  show(`
    <div class="bar">
      <div class="segs"><button class="seg" data-v="week" aria-pressed="${S.view === "week"}">Week</button><button class="seg" data-v="month" aria-pressed="${S.view === "month"}">Month</button></div>
      <button class="iconbtn" id="prev" aria-label="Before">‹</button>
      <label class="daypick"><span class="dname">${esc(title)}</span><span class="dsub">Tap to pick</span>${S.view === "week" ? `<input type="date" id="from" value="${a}" aria-label="Week of">` : `<input type="month" id="from" value="${a.slice(0, 7)}" aria-label="Month">`}</label>
      <button class="iconbtn" id="next" aria-label="After">›</button>
      <button class="btn" id="xl">Excel</button><button class="btn" id="pdf">PDF</button>
    </div>
    <p class="msg" id="xlmsg"></p>
    <p class="msg">${CODES.map(([c, w]) => `<span class="pill c-${c}">${c} = ${w}</span>`).join(" ")} · tap a square to change it</p>
    <div class="scroll"><table class="grid">
      <thead><tr><th class="nm">Name</th>${days.map((d) => `<th class="${d === today ? "today" : ""}">${DAYS[dow(d)].slice(0, S.view === "week" ? 3 : 2)}<br>${+d.slice(8)}</th>`).join("")}<th>In</th><th>Late</th><th>Abs</th><th>Sick</th><th>Leave</th><th>Off</th></tr></thead>
      <tbody>${[...grouped(people)].map(([sec, list]) => `<tr class="sec"><td class="nm">${esc(sec)}</td><td colspan="${ncol - 1}"></td></tr>` + list.map((p) => `<tr class="${p.active ? "" : "left"}"><td class="nm">${esc(p.name)}</td>${days.map((d) => { const m = S.marks.get(key(p.id, d)); const r = S.roster.get(key(p.id, d)), fl = flagsFor(p, d);
          return `<td class="cell edit ${m ? "c-" + m.status : ""} ${fl.length ? "fl" : ""}" data-id="${p.id}" data-d="${d}" title="${esc((r ? "Rostered: " + SH[r.shift].n + ". " : "") + (m ? WORD[m.status] + (m.time_in ? " " + inOut(m) : "") + (m.note ? " · " + m.note : "") : "") + (fl.length ? " · " + fl.map((f) => f.t).join(", ") : ""))}">${m ? m.status : r ? `<span class="ros">${r.shift === "O" ? "off" : r.shift === "M" ? "am" : r.shift === "S" ? "pm" : "full"}</span>` : ""}</td>`; }).join("")}${tot([p.id])}</tr>`).join("")).join("")}
        <tr class="sec"><td class="nm">Came in</td>${days.map((d) => `<td>${counts(people.map((p) => p.id), [d]).in}</td>`).join("")}<td colspan="6"></td></tr>
      </tbody></table></div>`);
  if (quiet) { $(".scroll").scrollLeft = sx; window.scrollTo(0, sy); }
  document.querySelectorAll("[data-v]").forEach((x) => x.onclick = () => { S.view = x.dataset.v; pageGrid(); });
  $("#from").onchange = (e) => { if (!e.target.value) return; S.from = S.view === "week" ? monday(e.target.value) : e.target.value + "-01"; pageGrid(); };
  $("#prev").onclick = () => { S.from = S.view === "week" ? addDays(a, -7) : monthStart(addDays(a, -1)); pageGrid(); };
  $("#next").onclick = () => { S.from = S.view === "week" ? addDays(a, 7) : addDays(b, 1); pageGrid(); };
  $("#xl").onclick = () => excel(a, b, "#xlmsg");
  $("#pdf").onclick = () => pdf(a, b, "#xlmsg");
  document.querySelectorAll("td.cell").forEach((td) => td.onclick = () => editDay(+td.dataset.id, td.dataset.d, () => drawGrid(true)));
}

// ---- SUMMARY
async function pageSummary() {
  show(`<p class="msg">Loading…</p>`);
  await Promise.all([loadStaff(), loadMarks(S.sumFrom, S.sumTo), loadRoster(S.sumFrom, S.sumTo)]);
  const a = S.sumFrom, b = S.sumTo, days = range(a, b), upto = days.filter((d) => d <= todaySA());
  const people = S.staff.filter((p) => p.active || days.some((d) => S.marks.has(key(p.id, d))));
  const t = todaySA(), m0 = monday(t), lm = monthStart(addDays(monthStart(t), -1));
  const quick = [["This week", m0, addDays(m0, 6)], ["Last week", addDays(m0, -7), addDays(m0, -1)], ["This month", monthStart(t), monthEnd(t)], ["Last month", lm, monthEnd(lm)]];
  const notes = [];
  for (const d of days) for (const p of people) { const m = S.marks.get(key(p.id, d)); if (m && (m.time_in || m.time_out || m.note || m.status === "L" || m.status === "A" || m.status === "S")) notes.push({d, p, m}); }
  show(`
    <div class="bar">
      <label><span class="lbl">From</span><input type="date" id="a" value="${a}"></label>
      <label><span class="lbl">To</span><input type="date" id="b" value="${b}"></label>
      ${quick.map(([n, x, y], i) => `<button class="btn ${x === a && y === b ? "dark" : ""}" data-q="${i}">${n}</button>`).join("")}
      <button class="btn" id="xl">Excel</button><button class="btn" id="pdf">PDF</button>
    </div>
    <p class="msg" id="xlmsg"></p>
    <h3>${esc(nice(a))} – ${esc(nice(b))} <small>(${days.length} days)</small></h3>
    <div class="scroll"><table>
      <thead><tr><th>Name</th><th>Section</th><th class="n">Came in</th><th class="n">Late</th><th class="n">Absent</th><th class="n">Sick</th><th class="n">Leave</th><th class="n">Off</th><th class="n">Not marked</th><th class="n">Rostered</th><th class="n">Absent from shift</th><th class="n">Worked day off</th><th class="n">Wrong shift</th><th class="n">Late (roster)</th></tr></thead>
      <tbody>${[...grouped(people)].map(([, list]) => list.map((p) => { const c = counts([p.id], days), nm = counts([p.id], upto).none, fc = flagCounts([p.id], days);
        return `<tr class="${p.active ? "" : "left"}"><td class="b">${esc(p.name)}</td><td><small>${esc(p.section)}</small></td><td class="n b">${c.in}</td><td class="n">${c.L || ""}</td><td class="n">${c.A ? `<b style="color:var(--out)">${c.A}</b>` : ""}</td><td class="n">${c.S || ""}</td><td class="n">${c.LV || ""}</td><td class="n">${c.O || ""}</td><td class="n"><small>${nm || ""}</small></td><td class="n">${fc.rostered || ""}</td><td class="n">${fc.absent ? `<b style="color:var(--out)">${fc.absent}</b>` : ""}</td><td class="n">${fc.offworked || ""}</td><td class="n">${fc.wrong || ""}</td><td class="n">${fc.late || ""}</td></tr>`; }).join("")).join("")}</tbody>
    </table></div>
    <h3>Late, absent, sick and notes <small>(${notes.length})</small></h3>
    ${notes.length ? `<div class="scroll"><table><thead><tr><th>Day</th><th>Name</th><th>Section</th><th>Status</th><th>Time in</th><th>Time out</th><th>Note</th></tr></thead><tbody>${notes.map(({d, p, m}) => `<tr><td>${esc(DAYS[dow(d)])} ${esc(nice(d))}</td><td class="b">${esc(p.name)}</td><td><small>${esc(p.section)}</small></td><td><span class="pill c-${m.status}">${WORD[m.status]}</span></td><td>${esc(hm(m.time_in))}</td><td>${esc(hm(m.time_out))}</td><td>${esc(m.note || "")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="msg">None.</p>`}`);
  const go = (x, y) => { if (!x || !y) return; if (y < x) [x, y] = [y, x]; S.sumFrom = x; S.sumTo = y; pageSummary(); };
  $("#a").onchange = () => go($("#a").value, $("#b").value);
  $("#b").onchange = () => go($("#a").value, $("#b").value);
  document.querySelectorAll("[data-q]").forEach((btn) => btn.onclick = () => { const q = quick[+btn.dataset.q]; go(q[1], q[2]); });
  $("#xl").onclick = () => excel(a, b, "#xlmsg");
  $("#pdf").onclick = () => pdf(a, b, "#xlmsg");
}

// ---- STAFF LIST (tap a person to edit; add with one button)
async function pageStaff() {
  show(`<p class="msg">Loading…</p>`);
  await loadStaff();
  drawStaff();
}
function drawStaff() {
  const act = S.staff.filter((p) => p.active).length, left = S.staff.length - act, q = (S.sq || "").toLowerCase();
  const list = S.staff.filter((p) => (p.active || S.showLeft) && (!q || p.name.toLowerCase().includes(q)));
  show(`
    <div class="bar">
      <button class="btn dark big" id="add">+ Add a person</button>
      <label class="grow"><input type="search" id="sq" value="${esc(S.sq || "")}" placeholder="Find a name" aria-label="Find a name"></label>
    </div>
    <h3>Staff list <small>(${act} working${left ? `, ${left} left` : ""})</small></h3>
    <p class="msg">Tap a person to change their name, section or position. Someone left? Switch off "Working here". Their days stay in the register.</p>
    ${left ? `<label class="switch"><input type="checkbox" id="showleft" ${S.showLeft ? "checked" : ""}><span class="track"></span><span>Show people who left (${left})</span></label>` : ""}
    ${[...grouped(list)].map(([sec, l]) => `<section class="card"><div class="hd"><div><h2>${esc(sec)}</h2><span class="meta">${l.filter((p) => p.active).length} working</span></div></div>
      <div class="bd plist">${l.map((p) => `<button class="prow ${p.active ? "" : "left"}" data-id="${p.id}"><span class="av">${esc(initials(p.name))}</span><span class="nm"><b>${esc(p.name)}</b><small>${esc(p.position || "")}${p.daily_rate != null ? " · " + R(+p.daily_rate) + " a day" : ""}</small></span><span class="tag ${p.active ? "on" : ""}">${p.active ? "Working" : "Left"}</span><span class="chev" aria-hidden="true">›</span></button>`).join("")}</div></section>`).join("") || `<p class="msg">Nobody found.</p>`}`);
  $("#add").onclick = () => editPerson(null);
  $("#sq").oninput = (e) => { S.sq = e.target.value; const pos = e.target.selectionStart; drawStaff(); const x = $("#sq"); x.focus(); x.setSelectionRange(pos, pos); };
  if ($("#showleft")) $("#showleft").onchange = (e) => { S.showLeft = e.target.checked; drawStaff(); };
  document.querySelectorAll(".prow").forEach((b) => b.onclick = () => editPerson(S.staff.find((p) => p.id === +b.dataset.id)));
}
function editPerson(p) {
  const secs = [...new Set([...SECTIONS, ...S.staff.map((x) => x.section)])];
  const pos = [...new Set(S.staff.map((x) => x.position).filter(Boolean))].sort();
  const el = sheet(`
    <div class="sh-hd"><div><b>${p ? esc(p.name) : "Add a person"}</b><small>${p ? esc(p.section) : "New staff member"}</small></div><button class="x" data-close aria-label="Close">×</button></div>
    <div class="fgrid">
      <div class="full"><span class="lbl">Name</span><input id="f-name" value="${esc(p ? p.name : "")}" autocomplete="off"></div>
      <div><span class="lbl">Section</span><select id="f-sec">${secs.map((s) => `<option ${s === (p ? p.section : (S.section || "Waiters")) ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></div>
      <div><span class="lbl">Position</span><input id="f-pos" value="${esc(p ? p.position || "" : "")}" placeholder="e.g. Waitron, Barman" list="poslist" autocomplete="off"></div>
      <div><span class="lbl">Daily rate (R)</span><input id="f-rate" type="number" inputmode="decimal" min="0" step="0.01" value="${p && p.daily_rate != null ? +p.daily_rate : ""}" placeholder="e.g. 250"></div>
      ${p ? `<label class="switch full"><input type="checkbox" id="f-act" ${p.active ? "checked" : ""}><span class="track"></span><span>Working here</span></label>` : ""}
    </div>
    <datalist id="poslist">${pos.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
    <p class="msg" id="shmsg"></p>
    <div class="sh-ft"><button class="btn ghost" data-close>Cancel</button><button class="btn dark" id="ok">${p ? "Save" : "Add"}</button></div>`);
  if (!p) setTimeout(() => $("#f-name", el).focus(), 50);
  $("#ok", el).onclick = async () => {
    const name = $("#f-name", el).value.trim();
    if (!name) return say($("#shmsg", el), "Type a name.", true);
    const rv = $("#f-rate", el).value.trim();
    if (rv !== "" && !(+rv >= 0)) return say($("#shmsg", el), "Type a daily rate like 250, or leave it empty.", true);
    const row = {name, section: $("#f-sec", el).value, position: $("#f-pos", el).value.trim() || null, daily_rate: rv === "" ? null : Math.round(+rv * 100) / 100};
    say($("#shmsg", el), "Saving…"); $("#ok", el).disabled = true;
    let res;
    if (p) { row.active = $("#f-act", el).checked; res = await db.from("staff").update(row).eq("id", p.id); }
    else { row.sort = Math.max(0, ...S.staff.map((x) => x.sort || 0)) + 1; res = await db.from("staff").insert(row); }
    if (res.error) { $("#ok", el).disabled = false; return say($("#shmsg", el), res.error.message, true); }
    closeSheet(); toast(p ? `${name} saved` : `${name} added`);
    await loadStaff(); drawStaff();
  };
}

// ---- PAY (daily rate x paid days; managers type the rate on each row)
const R = (n) => "R " + (Math.round(n * 100) / 100).toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
async function loadSettings() {
  const {data, error} = await db.from("register_settings").select("*");
  if (error) throw new Error(error.message);
  S.set = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
}
const paidCodes = () => ["P", "L", ...(S.set?.pay_sick === "yes" ? ["S"] : []), ...(S.set?.pay_leave === "yes" ? ["LV"] : [])];
function payRows(days) {
  const people = [...grouped(S.staff.filter((p) => p.active || days.some((d) => S.marks.has(key(p.id, d))) || S.adj.some((r) => r.staff_id === p.id && days.includes(r.day))))].flatMap(([, l]) => l);
  return people.map((p) => payOf(p, days));
}
async function pagePay() {
  show(`<p class="msg">Loading…</p>`);
  const a = monday(S.payFrom), days = range(a, addDays(a, 6));
  await Promise.all([loadStaff(), loadMarks(days[0], days[6]), loadSettings(), loadAdj(days[0], days[6]), loadRoster(days[0], days[6])]);
  drawPay();
}
function drawPay() {
  const a = monday(S.payFrom), b = addDays(a, 6), days = range(a, b), rows = payRows(days);
  const total = rows.reduce((n, r) => n + (r.pay || 0), 0), noRate = rows.filter((r) => r.rate == null).length, unmarked = rows.reduce((n, r) => n + r.notMarked, 0);
  const sw = (k, label) => `<label class="switch"><input type="checkbox" data-set="${k}" ${S.set[k] === "yes" ? "checked" : ""}><span class="track"></span><span>${label}</span></label>`;
  show(`
    <div class="daybar">
      <button class="iconbtn" id="prev" aria-label="Week before">‹</button>
      <label class="daypick"><span class="dname">${esc(nice(a, {year: undefined}))} – ${esc(nice(b))}</span><span class="dsub">Pay week Monday to Sunday · tap to pick</span><input type="date" id="from" value="${a}" aria-label="Week of"></label>
      <button class="iconbtn" id="next" aria-label="Week after">›</button>
    </div>
    <div class="paytop">
      <div class="chip big"><b>${R(total)}</b><span>Pay this week</span></div>
      <div class="chip"><b>${rows.reduce((n, r) => n + r.paidDays, 0)}</b><span>Paid days</span></div>
      <div class="chip ${noRate ? "warn" : ""}"><b>${noRate}</b><span>No rate yet</span></div>
      <div class="chip ${unmarked ? "warn" : ""}"><b>${unmarked}</b><span>Days not marked</span></div>
      ${(() => { const ex = rows.reduce((n, r) => n + r.ot + r.dbl + r.extra, 0), de = rows.reduce((n, r) => n + r.ded, 0), fc = rows.reduce((n, r) => n + days.reduce((k, d) => k + flagsFor(r.p, d).length, 0), 0);
        return `<div class="chip"><b>+${R(ex)}</b><span>Overtime + extras</span></div><div class="chip ${de ? "neg" : ""}"><b>${money(de)}</b><span>Deductions</span></div><div class="chip ${fc ? "warn" : ""}"><b>${fc}</b><span>Roster checks</span></div>`; })()}
    </div>
    <div class="exports"><button class="btn dark big" id="xl">Download Excel</button><button class="btn big" id="pdf">Download PDF</button><span class="msg" id="xlmsg"></span></div>
    <details class="card rules"><summary class="hd"><div><h2>How pay is worked out</h2><span class="meta">Daily rate × paid days, plus overtime, double shifts and extra pay, minus deductions. Present and Late are paid days; Absent and Off are not. Tap a name to see and change everything for that person.</span></div></summary>
      <div class="bd">${sw("pay_sick", "Pay sick days")}${sw("pay_leave", "Pay leave days")}<p class="msg">These switches count for every manager.</p></div></details>
    ${[...new Map(rows.map((r) => [r.p.section, rows.filter((x) => x.p.section === r.p.section)]))].map(([sec, list]) => `
      <section class="card"><div class="hd"><div><h2>${esc(sec)}</h2><span class="meta">${list.length} people</span></div><b class="sectot">${R(list.reduce((n, r) => n + (r.pay || 0), 0))}</b></div>
      <div class="bd plist">${list.map((r) => `<div class="payrow ${r.p.active ? "" : "left"}" data-id="${r.p.id}">
        <button class="nm namebtn" data-card="${r.p.id}"><b>${esc(r.p.name)} <span class="paylink">Open ›</span></b><small>${esc(sub(r.p))}${r.p.active ? "" : " · left"}</small>
          <small class="days">${r.paidDays} paid day${r.paidDays === 1 ? "" : "s"}${r.c.L ? ` · ${r.c.L} late` : ""}${r.c.A ? ` · <span class="bad">${r.c.A} absent</span>` : ""}${r.c.S ? ` · ${r.c.S} sick` : ""}${r.c.LV ? ` · ${r.c.LV} leave` : ""}${r.c.O ? ` · ${r.c.O} off` : ""}${r.notMarked ? ` · <span class="bad">${r.notMarked} not marked</span>` : ""}</small>
          ${r.ot || r.dbl || r.extra || r.ded ? `<small class="days">Base ${R(r.base)}${r.ot ? ` · overtime +${R(r.ot)}` : ""}${r.dbl ? ` · double shift +${R(r.dbl)}` : ""}${r.extra ? ` · extra +${R(r.extra)}` : ""}${r.ded ? ` · <span class="bad">deductions ${money(r.ded)}</span>` : ""}</small>` : ""}
          ${(() => { const fl = days.flatMap((d) => flagsFor(r.p, d)); return fl.length ? `<small class="days">${fl.map((f) => `<span class="flag f-${f.k}">${esc(FLAGWORD[f.k])}</span>`).join(" ")}</small>` : ""; })()}</button>
        <label class="rate"><span>R</span><input type="number" inputmode="decimal" min="0" step="0.01" value="${r.rate == null ? "" : r.rate}" placeholder="Rate" aria-label="Daily rate for ${esc(r.p.name)}"><small>per day</small></label>
        <b class="pay">${r.pay == null ? `<span class="muted">—</span>` : money(r.pay)}</b>
      </div>`).join("")}</div></section>`).join("")}`);
  $("#from").onchange = (e) => { if (e.target.value) { S.payFrom = monday(e.target.value); pagePay(); } };
  $("#prev").onclick = () => { S.payFrom = addDays(a, -7); pagePay(); };
  $("#next").onclick = () => { S.payFrom = addDays(a, 7); pagePay(); };
  $("#xl").onclick = () => excel(a, b, "#xlmsg");
  $("#pdf").onclick = () => pdf(a, b, "#xlmsg");
  document.querySelectorAll("[data-set]").forEach((x) => x.onchange = async () => {
    const {error} = await db.from("register_settings").update({value: x.checked ? "yes" : "no"}).eq("key", x.dataset.set);
    if (error) { x.checked = !x.checked; return toast("Not saved: " + error.message); }
    S.set[x.dataset.set] = x.checked ? "yes" : "no"; toast("Saved"); const open = $(".rules").open; drawPay(); $(".rules").open = open;
  });
  document.querySelectorAll("[data-card]").forEach((x) => x.onclick = () => openCard(+x.dataset.card, a, "pay", async () => { await loadAdj(a, b); const y = window.scrollY; drawPay(); window.scrollTo(0, y); }));
  document.querySelectorAll(".payrow input").forEach((inp) => inp.onchange = async () => {
    const id = +inp.closest(".payrow").dataset.id, p = S.staff.find((x) => x.id === id), v = inp.value.trim() === "" ? null : Math.round(+inp.value * 100) / 100;
    if (v != null && !(v >= 0)) return toast("Type a rate like 250");
    const was = p.daily_rate;
    const {error} = await db.from("staff").update({daily_rate: v}).eq("id", id);
    if (error) return toast("Not saved: " + error.message);
    p.daily_rate = v; const y = window.scrollY; drawPay(); window.scrollTo(0, y);
    toast(`${p.name}: ${v == null ? "rate removed" : R(v) + " a day"}`, async () => { const r = await db.from("staff").update({daily_rate: was}).eq("id", id); if (r.error) throw new Error(r.error.message); p.daily_rate = was; drawPay(); });
  });
}

// ---- PDF (opens a print-ready page; choose "Save as PDF")
async function pdf(a, b, msgSel) {
  const w = window.open("", "_blank");
  if (!w) return say(msgSel, "Allow pop-ups for this site to make the PDF.", true);
  w.document.write("<p style='font-family:sans-serif'>Making the PDF…</p>");
  try {
    await Promise.all([loadMarks(a, b), loadAdj(a, b), loadRoster(a, b), S.set ? null : loadSettings()]);
    const days = range(a, b), rows = payRows(days), period = `${nice(a)} – ${nice(b)}`;
    const total = rows.reduce((n, r) => n + (r.pay || 0), 0);
    const logo = new URL("../db/logo.png", location.href).href;
    const cell = (p, d) => { const m = S.marks.get(key(p.id, d)), r = S.roster.get(key(p.id, d)), fl = flagsFor(p, d), ro = r ? `<i>${r.shift === "O" ? "off" : r.shift === "M" ? "am" : r.shift === "S" ? "pm" : "full"}</i>` : "";
      if (!m) return `<td class="c">${ro}</td>`; return `<td class="c c-${m.status}${fl.length ? " fl" : ""}"><b>${m.status}</b>${ro}${m.time_in || m.time_out ? `<small>${esc(hm(m.time_in))}${m.time_out ? "–" + esc(hm(m.time_out)) : ""}</small>` : ""}</td>`; };
    let sec = "";
    const regRows = rows.map((r) => { const h = r.p.section !== sec ? `<tr class="sec"><td colspan="${days.length + 4}">${esc(r.p.section)}</td></tr>` : ""; sec = r.p.section;
      return h + `<tr><td class="nm"><b>${esc(r.p.name)}</b><small>${esc(r.p.position || "")}</small></td>${days.map((d) => cell(r.p, d)).join("")}<td class="n">${r.c.in}</td><td class="n">${r.c.A || ""}</td><td class="n">${r.c.S + r.c.LV || ""}</td></tr>`; }).join("");
    sec = "";
    const payRowsHtml = rows.map((r) => { const h = r.p.section !== sec ? `<tr class="sec"><td colspan="9">${esc(r.p.section)}</td></tr>` : ""; sec = r.p.section;
      return h + `<tr><td class="nm"><b>${esc(r.p.name)}</b><small>${esc(r.p.position || "")}</small></td><td class="n b">${r.paidDays}</td><td class="n">${r.rate == null ? "" : R(r.rate)}</td><td class="n">${R(r.base)}</td><td class="n">${r.ot ? R(r.ot) : ""}</td><td class="n">${r.dbl ? R(r.dbl) : ""}</td><td class="n">${r.extra ? R(r.extra) : ""}</td><td class="n">${r.ded ? money(r.ded) : ""}</td><td class="n b">${r.pay == null ? "" : money(r.pay)}</td></tr>`; }).join("");
    const adjHtml = rows.flatMap((r) => r.list.map((x) => `<tr><td>${esc(DAYS[dow(x.day)])} ${esc(nice(x.day, {year: undefined}))}</td><td><b>${esc(r.p.name)}</b></td><td>${esc(KIND[x.kind])}</td><td>${x.kind === "overtime" && x.hours ? esc(`${x.hours} h × ${R(x.rate || 0)}`) : ""}</td><td>${esc(x.note || "")}</td><td class="n b">${money(x.amount)}</td></tr>`)).join("");
    const head = (title) => `<div class="hdr"><img src="${logo}" alt=""><div class="addr"><b>The Boma Café Sandton</b><br>127 Wroxham Road, Paulshof, Sandton, Johannesburg<br>info@thebomacafe.co.za | 071 592 1190</div></div>
      <h1>${title}</h1><div class="grid"><div><span>Week</span><b>${esc(period)}</b></div><div><span>Staff</span><b>${rows.length}</b></div><div><span>Pay this week</span><b>${R(total)}</b></div><div><span>Printed</span><b>${esc(nice(todaySA()))}</b></div></div>`;
    w.document.open();
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Boma_Staff_Register_and_Pay_${a}_to_${b}</title><style>
      @page { size: A4 landscape; margin: 10mm 10mm 14mm; }
      * { box-sizing: border-box; } body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 9pt; margin: 0; }
      .page + .page { break-before: page; }
      .hdr { display: flex; justify-content: space-between; align-items: flex-start; } .hdr img { height: 16mm; }
      .addr { text-align: right; font-size: 8pt; line-height: 1.45; color: #333; } .addr b { font-size: 10pt; color: #111; }
      h1 { font-size: 16pt; font-weight: 600; margin: 3mm 0 2mm; }
      .grid { display: flex; gap: 6mm; background: #efefef; padding: 2mm 3mm; margin-bottom: 3mm; } .grid div { flex: 1; } .grid span { display: block; font-size: 7pt; color: #666; } .grid b { font-size: 9.5pt; }
      table { width: 100%; border-collapse: collapse; } th, td { border: .6pt solid #999; padding: 1mm 1.5mm; vertical-align: middle; }
      thead { display: table-header-group; } tr { break-inside: avoid; }
      th { background: #e4e4e4; font-size: 7.5pt; } td.nm small { display: block; color: #666; font-size: 7pt; } td.nm { white-space: nowrap; }
      tr.sec td { background: #f3f3f3; font-weight: bold; } .n { text-align: right; } .b { font-weight: bold; }
      td.c { text-align: center; } td.c small { display: block; font-size: 6.5pt; color: #333; } td.c i { display: block; font-style: normal; font-size: 6pt; color: #777; } td.fl { box-shadow: inset 0 0 0 1.5pt #c0392b; }
      .c-P { background: #c6efce; } .c-L { background: #ffeb9c; } .c-A { background: #ffc7ce; } .c-S { background: #ddebf7; } .c-LV { background: #e4dfec; } .c-O { background: #e7e6e6; }
      tfoot td { font-weight: bold; background: #f3f3f3; } .h2 { font-size: 11pt; margin: 5mm 0 2mm; }
      .key { font-size: 7.5pt; margin: 2mm 0 0; color: #333; }
      .sig { margin-top: 6mm; break-inside: avoid; page-break-inside: avoid; } .sig td { border: 0; border-bottom: .6pt solid #999; padding: 5mm 2mm 1mm; } .sig th { border: 0; border-bottom: .6pt solid #555; background: none; text-align: left; color: #555; font-weight: normal; }
      .foot { position: fixed; bottom: 0; left: 0; right: 0; display: flex; justify-content: space-between; font-size: 7pt; color: #555; background: #fff; }
      .page { padding-bottom: 6mm; }
      .tip { font-family: sans-serif; background: #fff4e5; border: 1px solid #e2581b; padding: 10px 14px; margin: 0 0 12px; border-radius: 8px; }
      @media print { .tip { display: none; } }
    </style></head><body>
    <div class="tip">To save as a PDF: in the print box choose <b>Save as PDF</b>, then Save.</div>
    <div class="page">${head("Staff attendance register")}
      <table><thead><tr><th>Name</th>${days.map((d) => `<th>${DAYS[dow(d)]}<br>${esc(nice(d, {year: undefined}))}</th>`).join("")}<th>Came in</th><th>Absent</th><th>Sick / leave</th></tr></thead><tbody>${regRows}</tbody></table>
      <p class="key">${CODES.map(([c, ww]) => `${c} = ${ww}`).join(" &nbsp; ")} &nbsp;·&nbsp; small grey = rostered shift (am 09:00–17:30, pm 13:00–late, full 09:00–late) &nbsp;·&nbsp; red box = roster check &nbsp;·&nbsp; times are in–out</p></div>
    <div class="page">${head("Weekly pay")}
      <table><thead><tr><th>Name</th><th>Paid days</th><th>Daily rate</th><th>Base pay</th><th>Overtime</th><th>Double shifts</th><th>Extra pay</th><th>Deductions</th><th>Total pay</th></tr></thead><tbody>${payRowsHtml}</tbody>
      <tfoot><tr><td>Total</td><td class="n">${rows.reduce((n, r) => n + r.paidDays, 0)}</td><td></td><td class="n">${R(rows.reduce((n, r) => n + r.base, 0))}</td><td class="n">${R(rows.reduce((n, r) => n + r.ot, 0))}</td><td class="n">${R(rows.reduce((n, r) => n + r.dbl, 0))}</td><td class="n">${R(rows.reduce((n, r) => n + r.extra, 0))}</td><td class="n">${money(rows.reduce((n, r) => n + r.ded, 0))}</td><td class="n">${money(total)}</td></tr></tfoot></table>
      ${adjHtml ? `<h2 class="h2">Overtime, double shifts, extra pay and deductions</h2><table><thead><tr><th>Day</th><th>Name</th><th>Type</th><th>Hours</th><th>Reason</th><th>Amount</th></tr></thead><tbody>${adjHtml}</tbody></table>` : ""}
      <p class="key">Paid days = ${paidCodes().map((c) => WORD[c]).join(" + ")}. Pay = daily rate × paid days.</p>
      <table class="sig"><tr><th style="width:32%">Name</th><th style="width:22%">Capacity</th><th style="width:30%">Signature</th><th>Date</th></tr><tr><td></td><td>Manager</td><td></td><td></td></tr></table></div>
    <div class="foot"><span>Staff register and weekly pay · ${esc(period)}</span><span>Prepared by Christopher</span></div>
    </body></html>`);
    w.document.close();
    const go = () => { w.focus(); w.print(); };
    const img = w.document.querySelector("img");
    if (img && !img.complete) { img.onload = go; img.onerror = go; } else setTimeout(go, 300);
    say(msgSel, "PDF ready: choose Save as PDF in the print box.");
  } catch (e) { w.close(); say(msgSel, "Could not make the PDF: " + e.message, true); }
}

// ------------------------------------------------------------------ Excel (Register + Summary + Late & notes)
async function excel(a, b, msgSel) {
  say(msgSel, "Making the Excel file…");
  try {
    await loadMarks(a, b);
    const days = range(a, b), upto = days.filter((d) => d <= todaySA());
    const people = [...grouped(S.staff.filter((p) => p.active || days.some((d) => S.marks.has(key(p.id, d)))))].flatMap(([, l]) => l);
    const period = `${nice(a)} – ${nice(b)}`;
    const reg = {name: "Register", title: "Staff Register", sub: `The Boma Cafe Sandton · ${period}`, noFilter: true,
      cols: [{h: "Name", w: 16}, {h: "Section", w: 13}, {h: "Position", w: 14}, ...days.map((d) => ({h: `${DAYS[dow(d)]} ${+d.slice(8)}`, w: 7})),
             {h: "Came in", w: 8}, {h: "Late", w: 6}, {h: "Absent", w: 7}, {h: "Sick", w: 6}, {h: "Leave", w: 7}, {h: "Off", w: 6}],
      rows: people.map((p) => { const c = counts([p.id], days);
        return [p.name + (p.active ? "" : " (left)"), p.section, p.position || "", ...days.map((d) => { const m = S.marks.get(key(p.id, d)); return m ? {v: m.status, s: "c" + m.status} : ""; }), c.in, c.L, c.A, c.S, c.LV, c.O]; })};
    reg.rows.push([], [{v: "Came in", s: "b"}, "", "", ...days.map((d) => counts(people.map((p) => p.id), [d]).in)],
                  [{v: CODES.map(([c, w]) => `${c} = ${w}`).join("   "), s: "sub"}]);
    const sum = {name: "Summary", title: "Staff Attendance Summary", sub: `The Boma Cafe Sandton · ${period}`,
      cols: [{h: "Name", w: 16}, {h: "Section", w: 13}, {h: "Position", w: 14}, {h: "Came in", t: "n"}, {h: "Late", t: "n"}, {h: "Absent", t: "n"}, {h: "Sick", t: "n"}, {h: "Leave", t: "n"}, {h: "Off", t: "n"}, {h: "Not marked", t: "n", w: 11}],
      rows: people.map((p) => { const c = counts([p.id], days); return [p.name + (p.active ? "" : " (left)"), p.section, p.position || "", c.in, c.L, c.A, c.S, c.LV, c.O, counts([p.id], upto).none]; })};
    const notes = {name: "Late & notes", title: "Late, Absent, Sick and Notes", sub: `The Boma Cafe Sandton · ${period}`,
      cols: [{h: "Date", t: "d", w: 12}, {h: "Day", w: 6}, {h: "Name", w: 16}, {h: "Section", w: 13}, {h: "Status", w: 9}, {h: "Time in", w: 8}, {h: "Time out", w: 9}, {h: "Note", w: 50}], rows: []};
    for (const d of days) for (const p of people) { const m = S.marks.get(key(p.id, d));
      if (m && (m.time_in || m.time_out || m.note || ["L", "A", "S"].includes(m.status))) notes.rows.push([d, DAYS[dow(d)], p.name, p.section, {v: WORD[m.status], s: "c" + m.status}, hm(m.time_in), hm(m.time_out), m.note || ""]); }
    if (!S.set) await loadSettings();
    await Promise.all([loadAdj(a, b), loadRoster(a, b)]);
    const pr = payRows(days);
    const pay = {name: "Pay", title: "Staff Pay", sub: `The Boma Cafe Sandton · ${period} · paid days = ${paidCodes().map((c) => WORD[c]).join(" + ")}`,
      cols: [{h: "Name", w: 16}, {h: "Section", w: 13}, {h: "Position", w: 14}, {h: "Present", t: "n"}, {h: "Late", t: "n"}, {h: "Absent", t: "n"}, {h: "Sick", t: "n"}, {h: "Leave", t: "n"}, {h: "Off", t: "n"}, {h: "Paid days", t: "n", w: 10}, {h: "Daily rate", t: "r", w: 12}, {h: "Base pay", t: "r", w: 12},
             {h: "Overtime hrs", t: "n", w: 12}, {h: "Overtime", t: "r", w: 12}, {h: "Double shifts", t: "r", w: 13}, {h: "Extra pay", t: "r", w: 12}, {h: "Deductions", t: "r", w: 12}, {h: "Total pay", t: "r", w: 13}],
      rows: pr.map((r) => [r.p.name + (r.p.active ? "" : " (left)"), r.p.section, r.p.position || "", r.c.P, r.c.L, r.c.A, r.c.S, r.c.LV, r.c.O, r.paidDays, r.rate == null ? "" : r.rate, r.base, r.otHours || "", r.ot || "", r.dbl || "", r.extra || "", r.ded || "", r.pay == null ? "" : r.pay])};
    const tot = (f) => pr.reduce((n, r) => n + (r[f] || 0), 0);
    pay.rows.push([], [{v: "Total", s: "b"}, "", "", "", "", "", "", "", "", {v: tot("paidDays"), s: "b"}, "", {v: tot("base"), s: "br"}, tot("otHours") || "", {v: tot("ot"), s: "br"}, {v: tot("dbl"), s: "br"}, {v: tot("extra"), s: "br"}, {v: tot("ded"), s: "br"}, {v: tot("pay"), s: "br"}]);
    const adjSheet = {name: "Extras & deductions", title: "Overtime, Double Shifts, Extra Pay and Deductions", sub: `The Boma Cafe Sandton · ${period}`,
      cols: [{h: "Date", t: "d", w: 12}, {h: "Day", w: 6}, {h: "Name", w: 16}, {h: "Section", w: 13}, {h: "Type", w: 18}, {h: "Hours", t: "n", w: 8}, {h: "Rate", t: "r", w: 10}, {h: "Amount", t: "r", w: 12}, {h: "Reason / note", w: 40}, {h: "Entered by", w: 12}],
      rows: pr.flatMap((r) => r.list.map((x) => [x.day, DAYS[dow(x.day)], r.p.name, r.p.section, KIND[x.kind], x.hours || "", x.rate || "", x.amount, x.note || "", x.created_by || ""]))};
    const chk = {name: "Roster check", title: "Roster Check", sub: `The Boma Cafe Sandton · ${period}`,
      cols: [{h: "Date", t: "d", w: 12}, {h: "Day", w: 6}, {h: "Name", w: 16}, {h: "Section", w: 13}, {h: "Rostered", w: 18}, {h: "Register", w: 10}, {h: "Time in", w: 8}, {h: "Check", w: 50}], rows: []};
    for (const d of days) for (const r of pr) { const ro = S.roster.get(key(r.p.id, d)), m = S.marks.get(key(r.p.id, d));
      for (const f of flagsFor(r.p, d)) chk.rows.push([d, DAYS[dow(d)], r.p.name, r.p.section, ro ? SH[ro.shift].n + (ro.shift === "O" ? "" : " " + SH[ro.shift].t) : "", m ? WORD[m.status] : "", m ? hm(m.time_in) : "", f.t]); }
    const blob = XL.book([reg, pay, adjSheet, chk, sum, notes]);
    const fn = `Boma_Staff_Register_and_Pay_${a}_to_${b}.xlsx`;
    const el = document.createElement("a"); el.href = URL.createObjectURL(blob); el.download = fn;
    document.body.append(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 4000);
    say(msgSel, "Downloaded " + fn + ".");
  } catch (e) { say(msgSel, "Could not make the file: " + e.message, true); }
}

// ------------------------------------------------------------------ login (managers only, 14 Dec 2026)
// Managers = stock database admins + the logins in register_managers (e.g. user name "managers").
// A user name without "@" is the register's own login: name@register.thebomacafe.co.za
const loginEmail = (s) => { s = s.trim().toLowerCase(); return s.includes("@") ? s : s.replace(/\s+/g, "") + "@register.thebomacafe.co.za"; };
function loginScreen(msg) {
  $("#who").innerHTML = "";
  document.querySelector("nav.menu").hidden = true;
  show(`<form class="card login" id="login"><div class="hd"><h2>Managers sign in</h2></div><div class="bd form">
    <label class="full"><span class="lbl">User name or email</span><input type="text" name="email" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label class="full"><span class="lbl">Password</span><input type="password" name="pw" autocomplete="current-password" required></label>
    <div class="full"><button class="btn dark">Sign in</button></div>
    <div class="full"><span class="msg ${msg ? "bad" : ""}" id="lmsg">${esc(msg || "The staff register is for managers only. One sign in for the whole Boma site.")}</span></div></div></form>`);
  $("#login").onsubmit = async (e) => {
    e.preventDefault(); say("#lmsg", "Signing in…");
    const {error} = await db.auth.signInWithPassword({email: loginEmail(e.target.email.value), password: e.target.pw.value});
    if (error) say("#lmsg", "Wrong user name or password.", true); else start();
  };
}
function notManager() {
  $("#who").innerHTML = "";
  document.querySelector("nav.menu").hidden = true;
  show(`<div class="card login"><div class="hd"><h2>Managers only</h2></div><div class="bd">
    <p class="msg">The staff register is for managers only. This login can't open it.</p>
    <p><button class="btn dark" id="asmgr">Sign in as a manager</button></p></div></div>`);
  $("#asmgr").onclick = async () => { try { localStorage.removeItem("boma_stock_pw"); } catch (e) {} await db.auth.signOut(); loginScreen(); };
}
async function start() {
  const {data} = await db.auth.getSession();
  if (!data.session) return loginScreen();
  S.me = data.session.user;
  const ok = await db.rpc("is_register_manager");
  if (ok.error) throw new Error(ok.error.message);
  if (ok.data !== true) return notManager();
  const roles = await db.from("user_roles").select("*").eq("user_id", S.me.id);
  const role = roles.data && roles.data[0];
  const nm = role ? null : await db.rpc("my_name");
  S.name = role ? role.name : (nm && nm.data) || "Manager"; S.admin = true;
  document.querySelector("nav.menu").hidden = false;
  $("#who").innerHTML = `${esc(S.name)} · can mark · <button class="link" id="out">Sign out</button>`;
  $("#out").onclick = async () => { try { localStorage.removeItem("boma_stock_pw"); } catch (e) {} await db.auth.signOut(); loginScreen(); };
  window.onhashchange = route; route();
}
window.addEventListener("DOMContentLoaded", () => {
  if (!CFG.url || !CFG.anonKey) { document.querySelector("nav.menu").hidden = true; show(`<p class="msg">The database is not connected yet.</p>`); return; }
  db = (window.BOMA_FAKE_DB) || supabase.createClient(CFG.url, CFG.anonKey);
  start().catch((e) => show(`<p class="msg bad">Could not reach the database: ${esc(e.message)}</p>`));
});
