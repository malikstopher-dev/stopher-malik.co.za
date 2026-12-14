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
           sumFrom: monday(todaySA()), sumTo: addDays(monday(todaySA()), 6), section: "", q: ""};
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
  ({today: pageToday, grid: pageGrid, summary: pageSummary, staff: pageStaff}[page] || pageToday)().catch((e) => show(`<p class="msg bad">Something went wrong: ${esc(e.message)}</p>`));
}
// keep the screen fresh when someone else marks on another phone
function autoRefresh(fn) {
  timer = setInterval(() => { if (!document.hidden && !document.activeElement?.matches("input, select")) fn(); }, 60000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && db && S.me) route(); });

const hm = (t) => (t || "").slice(0, 5);
const inOut = (m) => hm(m.time_in) + (m.time_out ? "–" + hm(m.time_out) : "");
const chip = (code, label, n) => `<div class="chip ${code ? "c-" + code : ""}"><b>${n}</b><span>${esc(label)}</span></div>`;

// ---- TODAY (one day, one tap per person)
async function pageToday() {
  show(`<p class="msg">Loading…</p>`);
  await Promise.all([loadStaff(), loadMarks(S.day, S.day)]);
  drawToday();
  autoRefresh(async () => { await loadMarks(S.day, S.day); drawToday(true); });
}
function drawToday(quiet) {
  const day = S.day, isToday = day === todaySA();
  const people = S.staff.filter((p) => p.active || S.marks.has(key(p.id, day)));
  const c = counts(people.map((p) => p.id), [day]);
  const want = people.filter((p) => (!S.section || p.section === S.section) && (!S.q || p.name.toLowerCase().includes(S.q.toLowerCase())));
  const secs = [...grouped(S.staff).keys()];
  const scrollY = window.scrollY;
  show(`
    <div class="bar">
      <label><span class="lbl">Day</span><input type="date" id="day" value="${day}"></label>
      <button class="btn" id="prev" aria-label="Day before">◀</button><button class="btn" id="next" aria-label="Day after">▶</button>
      ${isToday ? "" : `<button class="btn" id="now">Today</button>`}
      <label><span class="lbl">Section</span><select id="sec"><option value="">All sections</option>${secs.map((s) => `<option ${s === S.section ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
      <label class="grow"><span class="lbl">Find a name</span><input type="search" id="q" value="${esc(S.q)}" placeholder="e.g. Buhle"></label>
    </div>
    <h3>${esc(longDay(day))}${isToday ? " <small>(today)</small>" : ""}</h3>
    <div class="chips">${chip("P", "Came in", c.in)}${chip("L", "Late", c.L)}${chip("A", "Absent", c.A)}${chip("S", "Sick", c.S)}${chip("LV", "Leave", c.LV)}${chip("O", "Off", c.O)}${chip("", "Not marked", c.none)}</div>
    ${S.admin && c.none ? `<p><button class="btn" id="rest">Mark the ${c.none} not marked as Present</button> <span class="msg" id="restmsg"></span></p>` : ""}
    ${S.admin ? "" : `<p class="msg">View only.</p>`}
    ${[...grouped(want)].map(([sec, list]) => `
      <section class="card"><div class="hd"><h2>${esc(sec)}</h2><span class="meta">${counts(list.map((p) => p.id), [day]).in} of ${list.length} came in</span></div>
      <div class="bd">${list.map(personRow).join("")}</div></section>`).join("") || `<p class="msg">Nobody found.</p>`}`);
  if (quiet) window.scrollTo(0, scrollY);
  $("#day").onchange = (e) => { if (e.target.value) { S.day = e.target.value; pageToday(); } };
  $("#prev").onclick = () => { S.day = addDays(S.day, -1); pageToday(); };
  $("#next").onclick = () => { S.day = addDays(S.day, 1); pageToday(); };
  if ($("#now")) $("#now").onclick = () => { S.day = todaySA(); pageToday(); };
  $("#sec").onchange = (e) => { S.section = e.target.value; drawToday(); };
  $("#q").oninput = (e) => { S.q = e.target.value; const pos = e.target.selectionStart; drawToday(); const q = $("#q"); q.focus(); q.setSelectionRange(pos, pos); };
  if ($("#rest")) $("#rest").onclick = async (e) => {
    const b = e.target;
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = `Tap again to mark ${c.none} people Present`; b.classList.add("dark"); return; }
    b.disabled = true; say("#restmsg", "Saving…");
    const {data, error} = await db.rpc("mark_rest", {p_day: day, p_status: "P"});
    if (error) { b.disabled = false; return say("#restmsg", error.message, true); }
    await loadMarks(day, day); drawToday(true); say("#restmsg", `${data} marked Present.`);
  };
  document.querySelectorAll(".person").forEach(wirePerson);
}
function personRow(p) {
  const m = S.marks.get(key(p.id, S.day)) || {}, dis = S.admin ? "" : "disabled";
  return `<div class="person" data-id="${p.id}">
    <div class="nm"><b>${esc(p.name)}</b><small>${esc(p.position || "")}${p.active ? "" : " · left"}</small></div>
    <div class="codes">${CODES.map(([c, w]) => `<button class="code ${m.status === c ? "c-" + c : ""}" data-c="${c}" aria-pressed="${m.status === c}" title="${w}" ${dis}>${w}</button>`).join("")}</div>
    <div class="extra" ${m.status || m.note ? "" : "hidden"}>
      <label>Time in <input type="time" class="tm" value="${esc(hm(m.time_in))}" ${dis}></label>
      <label>Time out <input type="time" class="tout" value="${esc(hm(m.time_out))}" ${dis}></label>
      <input class="note" placeholder="Note (e.g. sick note, swapped shift)" value="${esc(m.note || "")}" ${dis}>
      <span class="st"></span>
    </div></div>`;
}
function wirePerson(row) {
  if (!S.admin) return;
  const id = +row.dataset.id, st = $(".st", row), extra = $(".extra", row);
  const status = (t, bad) => { st.textContent = t; st.className = "st " + (bad ? "err" : "ok"); };
  const cur = () => (S.marks.get(key(id, S.day)) || {});
  row.querySelectorAll(".code").forEach((b) => b.onclick = async () => {
    const was = cur().status, code = was === b.dataset.c ? "" : b.dataset.c;   // tap again = clear
    row.querySelectorAll(".code").forEach((x) => { const on = x.dataset.c === code; x.className = "code" + (on ? " c-" + code : ""); x.setAttribute("aria-pressed", on); });
    extra.hidden = !code; status("Saving…");
    let time = $(".tm", row).value;
    if (code === "L" && !time) { const n = new Date(Date.now() + 2 * 3600e3); if (S.day === todaySA()) { time = n.toISOString().slice(11, 16); $(".tm", row).value = time; } }
    try { await save(id, S.day, code, code ? time : "", code ? $(".note", row).value : "", code ? $(".tout", row).value : ""); status(code ? "Saved ✓" : "Cleared ✓"); updateChips(); }
    catch (e) { status("Not saved: " + e.message, true); }
  });
  const saveExtra = async () => {
    const code = cur().status;
    if (!code) return status("Tap a status first", true);
    status("Saving…");
    try { await save(id, S.day, code, $(".tm", row).value, $(".note", row).value, $(".tout", row).value); status("Saved ✓"); }
    catch (e) { status("Not saved: " + e.message, true); }
  };
  $(".tm", row).onchange = saveExtra;
  $(".tout", row).onchange = saveExtra;
  $(".note", row).onchange = saveExtra;
}
function updateChips() {
  const people = S.staff.filter((p) => p.active || S.marks.has(key(p.id, S.day)));
  const c = counts(people.map((p) => p.id), [S.day]);
  $(".chips").innerHTML = `${chip("P", "Came in", c.in)}${chip("L", "Late", c.L)}${chip("A", "Absent", c.A)}${chip("S", "Sick", c.S)}${chip("LV", "Leave", c.LV)}${chip("O", "Off", c.O)}${chip("", "Not marked", c.none)}`;
  document.querySelectorAll("section.card").forEach((card) => {
    const ids = [...card.querySelectorAll(".person")].map((r) => +r.dataset.id);
    $(".meta", card).textContent = `${counts(ids, [S.day]).in} of ${ids.length} came in`;
  });
  const r = $("#rest"); if (r) { if (!c.none) r.parentElement.remove(); else { delete r.dataset.sure; r.classList.remove("dark"); r.textContent = `Mark the ${c.none} not marked as Present`; } }
}

// ---- WEEK / MONTH grid
function gridDays() {
  if (S.view === "week") { const a = monday(S.from); return range(a, addDays(a, 6)); }
  return range(monthStart(S.from), monthEnd(S.from));
}
async function pageGrid() {
  show(`<p class="msg">Loading…</p>`);
  const days = gridDays();
  await Promise.all([loadStaff(), loadMarks(days[0], days[days.length - 1])]);
  drawGrid();
  autoRefresh(async () => { const d = gridDays(); await loadMarks(d[0], d[d.length - 1]); drawGrid(); });
}
function drawGrid() {
  const days = gridDays(), a = days[0], b = days[days.length - 1], today = todaySA();
  const people = S.staff.filter((p) => p.active || days.some((d) => S.marks.has(key(p.id, d))));
  const title = S.view === "week" ? `${nice(a, {year: undefined})} – ${nice(b)}` : new Date(a + "T00:00:00Z").toLocaleDateString("en-ZA", {month: "long", year: "numeric", timeZone: "UTC"});
  const tot = (ids) => { const c = counts(ids, days); return `<td class="tot c-P">${c.in}</td><td class="tot">${c.L || ""}</td><td class="tot">${c.A || ""}</td><td class="tot">${c.S || ""}</td><td class="tot">${c.LV || ""}</td><td class="tot">${c.O || ""}</td>`; };
  const ncol = days.length + 7;
  show(`
    <div class="bar">
      <label><span class="lbl">Show</span><select id="view"><option value="week" ${S.view === "week" ? "selected" : ""}>Week (Mon–Sun)</option><option value="month" ${S.view === "month" ? "selected" : ""}>Month</option></select></label>
      ${S.view === "week" ? `<label><span class="lbl">Week of</span><input type="date" id="from" value="${a}"></label>` : `<label><span class="lbl">Month</span><input type="month" id="from" value="${a.slice(0, 7)}"></label>`}
      <button class="btn" id="prev" aria-label="Before">◀</button><button class="btn" id="next" aria-label="After">▶</button>
      <button class="btn" id="xl">Download Excel</button>
    </div>
    <p class="msg" id="xlmsg"></p>
    <h3>${esc(title)}</h3>
    <p class="msg">${CODES.map(([c, w]) => `<span class="pill c-${c}">${c} = ${w}</span>`).join(" ")}${S.admin ? " · tap a square to change it" : ""}</p>
    <div class="scroll"><table class="grid">
      <thead><tr><th class="nm">Name</th>${days.map((d) => `<th class="${d === today ? "today" : ""}">${DAYS[dow(d)].slice(0, S.view === "week" ? 3 : 2)}<br>${+d.slice(8)}</th>`).join("")}<th>In</th><th>Late</th><th>Abs</th><th>Sick</th><th>Leave</th><th>Off</th></tr></thead>
      <tbody>${[...grouped(people)].map(([sec, list]) => `<tr class="sec"><td class="nm">${esc(sec)}</td><td colspan="${ncol - 1}"></td></tr>` + list.map((p) => `<tr class="${p.active ? "" : "left"}"><td class="nm">${esc(p.name)}</td>${days.map((d) => { const m = S.marks.get(key(p.id, d)); return `<td class="cell ${m ? "c-" + m.status : ""} ${S.admin ? "edit" : ""}" data-id="${p.id}" data-d="${d}" title="${esc(m ? WORD[m.status] + (m.time_in ? " " + inOut(m) : "") + (m.note ? " · " + m.note : "") : "")}">${m ? m.status : ""}</td>`; }).join("")}${tot([p.id])}</tr>`).join("")).join("")}
        <tr class="sec"><td class="nm">Came in</td>${days.map((d) => `<td>${counts(people.map((p) => p.id), [d]).in}</td>`).join("")}<td colspan="6"></td></tr>
      </tbody></table></div>`);
  $("#view").onchange = (e) => { S.view = e.target.value; pageGrid(); };
  $("#from").onchange = (e) => { if (!e.target.value) return; S.from = S.view === "week" ? monday(e.target.value) : e.target.value + "-01"; pageGrid(); };
  $("#prev").onclick = () => { S.from = S.view === "week" ? addDays(a, -7) : monthStart(addDays(a, -1)); pageGrid(); };
  $("#next").onclick = () => { S.from = S.view === "week" ? addDays(a, 7) : addDays(b, 1); pageGrid(); };
  $("#xl").onclick = () => excel(a, b, "#xlmsg");
  if (S.admin) document.querySelectorAll("td.cell").forEach((td) => td.onclick = (e) => popCell(td, e));
}
function popCell(td) {
  document.querySelectorAll(".pop").forEach((x) => x.remove());
  const id = +td.dataset.id, d = td.dataset.d, p = S.staff.find((x) => x.id === id), m = S.marks.get(key(id, d)) || {};
  const pop = document.createElement("div"); pop.className = "pop";
  pop.innerHTML = `<div class="t"><b>${esc(p.name)}</b> · ${esc(longDay(d))}</div>
    <div class="codes">${CODES.map(([c, w]) => `<button class="code c-${c}" data-c="${c}" aria-pressed="${m.status === c}">${w}</button>`).join("")}<button class="code" data-c="">Clear</button></div>
    <p class="msg" style="margin:8px 0 0"><button class="link" id="open">Times / note</button> · <button class="link" id="close">Close</button></p>`;
  document.body.append(pop);
  const r = td.getBoundingClientRect();
  pop.style.top = (window.scrollY + r.bottom + 4) + "px";
  pop.style.left = Math.max(8, Math.min(window.scrollX + r.left - 100, window.scrollX + document.documentElement.clientWidth - pop.offsetWidth - 8)) + "px";
  pop.querySelectorAll(".code").forEach((b) => b.onclick = async () => {
    pop.querySelectorAll(".code").forEach((x) => x.disabled = true);
    try { await save(id, d, b.dataset.c, b.dataset.c ? m.time_in : "", b.dataset.c ? m.note : "", b.dataset.c ? m.time_out : ""); pop.remove(); drawGrid(); }
    catch (e) { pop.querySelector(".t").insertAdjacentHTML("beforeend", `<div class="err">Not saved: ${esc(e.message)}</div>`); pop.querySelectorAll(".code").forEach((x) => x.disabled = false); }
  });
  $("#close", pop).onclick = () => pop.remove();
  $("#open", pop).onclick = () => { pop.remove(); S.day = d; S.q = p.name; S.section = ""; location.hash = "#today"; };
}
document.addEventListener("click", (e) => { if (!e.target.closest(".pop, td.cell")) document.querySelectorAll(".pop").forEach((x) => x.remove()); });

// ---- SUMMARY
async function pageSummary() {
  show(`<p class="msg">Loading…</p>`);
  await Promise.all([loadStaff(), loadMarks(S.sumFrom, S.sumTo)]);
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
      <button class="btn" id="xl">Download Excel</button>
    </div>
    <p class="msg" id="xlmsg"></p>
    <h3>${esc(nice(a))} – ${esc(nice(b))} <small>(${days.length} days)</small></h3>
    <div class="scroll"><table>
      <thead><tr><th>Name</th><th>Section</th><th class="n">Came in</th><th class="n">Late</th><th class="n">Absent</th><th class="n">Sick</th><th class="n">Leave</th><th class="n">Off</th><th class="n">Not marked</th></tr></thead>
      <tbody>${[...grouped(people)].map(([, list]) => list.map((p) => { const c = counts([p.id], days), nm = counts([p.id], upto).none;
        return `<tr class="${p.active ? "" : "left"}"><td class="b">${esc(p.name)}</td><td><small>${esc(p.section)}</small></td><td class="n b">${c.in}</td><td class="n">${c.L || ""}</td><td class="n">${c.A ? `<b style="color:var(--out)">${c.A}</b>` : ""}</td><td class="n">${c.S || ""}</td><td class="n">${c.LV || ""}</td><td class="n">${c.O || ""}</td><td class="n"><small>${nm || ""}</small></td></tr>`; }).join("")).join("")}</tbody>
    </table></div>
    <h3>Late, absent, sick and notes <small>(${notes.length})</small></h3>
    ${notes.length ? `<div class="scroll"><table><thead><tr><th>Day</th><th>Name</th><th>Section</th><th>Status</th><th>Time in</th><th>Time out</th><th>Note</th></tr></thead><tbody>${notes.map(({d, p, m}) => `<tr><td>${esc(DAYS[dow(d)])} ${esc(nice(d))}</td><td class="b">${esc(p.name)}</td><td><small>${esc(p.section)}</small></td><td><span class="pill c-${m.status}">${WORD[m.status]}</span></td><td>${esc(hm(m.time_in))}</td><td>${esc(hm(m.time_out))}</td><td>${esc(m.note || "")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="msg">None.</p>`}`);
  const go = (x, y) => { if (!x || !y) return; if (y < x) [x, y] = [y, x]; S.sumFrom = x; S.sumTo = y; pageSummary(); };
  $("#a").onchange = () => go($("#a").value, $("#b").value);
  $("#b").onchange = () => go($("#a").value, $("#b").value);
  document.querySelectorAll("[data-q]").forEach((btn) => btn.onclick = () => { const q = quick[+btn.dataset.q]; go(q[1], q[2]); });
  $("#xl").onclick = () => excel(a, b, "#xlmsg");
}

// ---- STAFF LIST
async function pageStaff() {
  show(`<p class="msg">Loading…</p>`);
  await loadStaff();
  const secOpts = (v) => [...new Set([...SECTIONS, ...S.staff.map((p) => p.section)])].map((s) => `<option ${s === v ? "selected" : ""}>${esc(s)}</option>`).join("");
  const dis = S.admin ? "" : "disabled";
  show(`
    ${S.admin ? `<form class="card" id="add"><div class="hd"><h2>Add a new person</h2></div><div class="bd form">
      <label><span class="lbl">Name</span><input name="name" required></label>
      <label><span class="lbl">Section</span><select name="section">${secOpts("Waiters")}</select></label>
      <label><span class="lbl">Position</span><input name="position" placeholder="e.g. Waitron, Barman"></label>
      <div><button class="btn dark">Add</button> <span class="msg" id="amsg"></span></div></div></form>` : ""}
    <h3>Staff list <small>(${S.staff.filter((p) => p.active).length} working, ${S.staff.filter((p) => !p.active).length} left)</small></h3>
    <p class="msg">Someone left? Untick "Working here". Their days stay in the register.</p>
    <div class="scroll"><table><thead><tr><th>Name</th><th>Section</th><th>Position</th><th>Working here</th><th></th></tr></thead>
    <tbody>${[...grouped(S.staff)].map(([, list]) => list.map((p) => `<tr data-id="${p.id}" class="${p.active ? "" : "left"}">
      <td><input class="f-name" value="${esc(p.name)}" ${dis}></td>
      <td><select class="f-sec" ${dis}>${secOpts(p.section)}</select></td>
      <td><input class="f-pos" value="${esc(p.position || "")}" ${dis}></td>
      <td><input type="checkbox" class="f-act" ${p.active ? "checked" : ""} ${dis}></td>
      <td>${S.admin ? `<button class="btn sm f-save" hidden>Save</button> <span class="msg"></span>` : ""}</td></tr>`).join("")).join("")}</tbody></table></div>`);
  if (!S.admin) return;
  $("#add").onsubmit = async (e) => {
    e.preventDefault(); const f = e.target, name = f.name.value.trim();
    if (!name) return;
    const sort = Math.max(0, ...S.staff.map((p) => p.sort || 0)) + 1;
    const {error} = await db.from("staff").insert({name, section: f.section.value, position: f.position.value.trim() || null, sort});
    if (error) return say("#amsg", error.message, true);
    pageStaff();
  };
  document.querySelectorAll("tr[data-id]").forEach((tr) => {
    const btn = $(".f-save", tr), msg = $(".msg", tr);
    tr.querySelectorAll("input, select").forEach((x) => x.oninput = x.onchange = () => { btn.hidden = false; msg.textContent = ""; });
    btn.onclick = async () => {
      const name = $(".f-name", tr).value.trim(); if (!name) return say(msg, "Name is empty", true);
      btn.disabled = true;
      const {error} = await db.from("staff").update({name, section: $(".f-sec", tr).value, position: $(".f-pos", tr).value.trim() || null, active: $(".f-act", tr).checked}).eq("id", +tr.dataset.id);
      btn.disabled = false;
      if (error) return say(msg, error.message, true);
      btn.hidden = true; say(msg, "Saved ✓");
      const p = S.staff.find((x) => x.id === +tr.dataset.id); Object.assign(p, {name, active: $(".f-act", tr).checked}); tr.className = p.active ? "" : "left";
    };
  });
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
    const blob = XL.book([reg, sum, notes]);
    const fn = `Boma_Staff_Register_${a}_to_${b}.xlsx`;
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
    <div class="full"><span class="msg ${msg ? "bad" : ""}" id="lmsg">${esc(msg || "The staff register is for managers only.")}</span></div></div></form>`);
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
