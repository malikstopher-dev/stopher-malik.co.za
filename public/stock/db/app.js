/* Boma stock database - website. Prepared by Christopher. */
"use strict";

const CFG = window.BOMA_DB || {};
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmtN = (x) => { if (x == null || x === "") return ""; const n = Number(x); return Math.abs(n - Math.round(n)) < 1e-9 ? String(Math.round(n)) : n.toFixed(3).replace(/0+$/, "").replace(/\.$/, ""); };
const money = (x) => "R " + Number(x || 0).toLocaleString("en-ZA", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const todaySA = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const nice = (d) => d ? new Date(d + (d.length === 10 ? "T00:00:00Z" : "")).toLocaleDateString("en-ZA", {day: "numeric", month: "short", year: "numeric", timeZone: d.length === 10 ? "UTC" : "Africa/Johannesburg"}) : "";
const niceTime = (t) => t ? new Date(t).toLocaleString("en-ZA", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg"}) : "";
const norm = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

const S = {me: null, admin: false, places: [], products: new Map(), byName: new Map(), stock: [], place: "all", q: ""};
let db = null;

// ------------------------------------------------------------------ quantities in bottles / packets
function perBottle(p) {
  if (!p) return null;
  const pp = Number(p.units_per_pack) || null;
  if (p.unit === "shot") return pp || (/\b1\s?l\b|1 litre|1000ml/i.test(`${p.size || ""} ${p.name}`) ? 40 : 30);
  if (p.unit === "glass") return pp || 3;
  if (p.unit === "stick") return pp || 20;
  return null;
}
const WORD = {shot: ["btl", "tots"], glass: ["btl", "glasses"], stick: ["pkt", "sticks"]};
function qty(p, q) {
  if (q == null) return "";
  q = Number(q);
  if (Math.abs(q) < 1e-9) return "0";
  const unit = p ? p.unit : "each", per = perBottle(p);
  if (per && WORD[unit]) {
    const [big, small] = WORD[unit], a = Math.abs(q), n = Math.floor(a / per + 1e-9), rest = a - n * per, parts = [];
    if (n) parts.push(`${n} ${big}`);
    if (rest > 1e-9 || !n) parts.push(`${fmtN(rest)} ${small}`);
    return (q < 0 ? "-" : "") + parts.join(" + ");
  }
  const u = {each: "", "-": ""}[unit] ?? unit;
  return `${fmtN(q)} ${u}`.trim();
}
// running low (same levels as the live stock page)
function minimum(placeId, p, cat) {
  const low = (p.name || "").toLowerCase(), store = placeId === "storeroom" || placeId === "back", u = p.unit;
  if (/empty keg|broken|damaged/.test(low)) return 0;
  if ((cat || "").startsWith("EQUIPMENT")) return 1;
  if (low.includes("keg")) return 2;
  if (u === "shot") return store ? perBottle(p) : 10;
  if (u === "glass") return store ? perBottle(p) : 2;
  if (u === "stick") return 20;
  if (u === "g" || u === "gram") return 20;
  if (u === "sachet") return 3;
  if (u === "kg" || u === "litre" || u === "-") return 1;
  if (u === "each") return placeId === "kitchen" ? 2 : store ? 6 : 4;
  return 2;
}
function status(r) {
  const p = S.products.get(r.product_id) || r;
  if (r.balance < -1e-9) return "check";
  if (Math.abs(r.balance) < 1e-9) return (r.qty_in > 0 || r.opening > 0) ? "out" : "none";
  const lvl = r.low_level != null ? Number(r.low_level) : minimum(r.place_id, p, r.category);
  return r.balance < lvl ? "low" : "ok";
}
const PILL = {out: "Out", low: "Running low", check: "Check: below 0", none: "No stock since the count", ok: ""};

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
async function loadBase() {
  const [places, products, roles] = await Promise.all([
    all(() => db.from("places").select("*").order("sort")),
    all(() => db.from("products").select("*").order("name")),
    db.from("user_roles").select("*").eq("user_id", S.me.id),
  ]);
  S.places = places;
  S.products = new Map(products.map((p) => [p.id, p]));
  S.byName = new Map(products.map((p) => [norm(p.name), p]));
  const role = roles.data && roles.data[0];
  if (!role) throw new Error("NO_ROLE");
  S.name = role.name; S.admin = role.role === "admin";
}
async function loadStock() {
  S.stock = (await all(() => db.from("stock_now").select("*").order("place_id").order("sort")))
    .map((r) => ({...r, opening: +r.opening, qty_in: +r.qty_in, qty_out: +r.qty_out, sold: +r.sold, balance: +r.balance}));
}
const placeName = (id) => (S.places.find((p) => p.id === id) || {}).name || id || "";

// ------------------------------------------------------------------ screens
function show(html) { $("#main").innerHTML = html; }
function say(el, text, bad) { if (typeof el === "string") el = $(el); if (el) { el.textContent = text; el.className = "msg" + (bad ? " bad" : ""); } }
function route() {
  const page = (location.hash || "#stock").slice(1).split("/")[0];
  document.querySelectorAll("nav.menu a").forEach((a) => a.setAttribute("aria-current", a.getAttribute("href") === "#" + page ? "page" : "false"));
  ({stock: pageStock, moves: pageMoves, till: pageTill, batch: S.admin ? pageBatch : pageStock}[page] || pageStock)().catch((e) => show(`<p class="msg bad">Something went wrong: ${esc(e.message)}</p>`));
}

// ---- STOCK
async function pageStock() {
  show(`<p class="msg">Loading stock…</p>`);
  await loadStock();
  const rows = S.stock.filter((r) => r.on_sheet || Math.abs(r.balance) > 1e-9);
  const counts = {};
  for (const r of rows) { r.st = status(r); const c = counts[r.place_id] ||= {out: 0, low: 0, check: 0}; if (c[r.st] != null) c[r.st]++; }
  const tile = (id, name) => { const c = counts[id] || {out: 0, low: 0, check: 0};
    return `<button class="tile" data-place="${esc(id)}" aria-pressed="${S.place === id}"><b>${esc(name)}</b><span class="nums">${c.out ? `<span class="pill out">${c.out} out</span>` : ""}${c.low ? `<span class="pill low">${c.low} low</span>` : ""}${c.check ? `<span class="pill check">${c.check} check</span>` : ""}${!c.out && !c.low && !c.check ? `<span class="ok">All fine</span>` : ""}</span></button>`; };
  show(`
    <div class="tiles">${S.places.map((p) => tile(p.id, p.name)).join("")}</div>
    <div class="bar">
      <label class="grow"><span class="lbl">Find an item</span><input type="search" id="q" value="${esc(S.q)}" placeholder="e.g. Castle Lite, Hennessy, Rotis"></label>
      <label><span class="lbl">Show</span><select id="only"><option value="">Everything</option><option value="need">Out, low and check only</option></select></label>
      <button class="btn" id="xl">Download Excel</button>
    </div>
    <p class="msg" id="xlmsg"></p>
    <div id="tbl"></div>`);
  document.querySelectorAll(".tile").forEach((b) => b.onclick = () => { S.place = S.place === b.dataset.place ? "all" : b.dataset.place; pageStock(); });
  const draw = () => {
    S.q = $("#q").value; const q = norm(S.q), need = $("#only").value === "need";
    const list = rows.filter((r) => (S.place === "all" || r.place_id === S.place) && (!q || norm(r.name).includes(q)) && (!need || ["out", "low", "check"].includes(r.st)));
    const groups = {};
    for (const r of list) (groups[S.place === "all" ? placeName(r.place_id) : (r.category || "Other")] ||= []).push(r);
    $("#tbl").innerHTML = list.length ? Object.entries(groups).map(([g, rs]) => `
      <h3>${esc(g)} <small>(${rs.length})</small></h3>
      <div class="scroll"><table><thead><tr><th>Item</th>${S.place === "all" ? "<th>Category</th>" : ""}<th class="n">Opening</th><th class="n">In</th><th class="n">Out</th><th class="n">Sold (till)</th><th class="n">Expected now</th><th></th></tr></thead><tbody>
      ${rs.map((r) => { const p = S.products.get(r.product_id); return `<tr><td>${esc(r.name)}</td>${S.place === "all" ? `<td>${esc(r.category || "")}</td>` : ""}<td class="n">${esc(qty(p, r.opening))}</td><td class="n">${r.qty_in ? esc(qty(p, r.qty_in)) : ""}</td><td class="n">${r.qty_out ? esc(qty(p, r.qty_out)) : ""}</td><td class="n">${r.sold ? esc(qty(p, r.sold)) : ""}</td><td class="n b">${esc(qty(p, r.balance))}</td><td>${r.st !== "ok" ? `<span class="pill ${r.st}">${PILL[r.st]}</span>` : ""}</td></tr>`; }).join("")}
      </tbody></table></div>`).join("") : `<p class="msg">Nothing matches.</p>`;
  };
  $("#q").oninput = draw; $("#only").onchange = draw; draw();
  $("#xl").onclick = () => {
    const places = S.place === "all" ? S.places : S.places.filter((p) => p.id === S.place);
    const sheets = places.map((pl) => ({
      name: pl.name, title: `STOCK SHEET - ${pl.name.toUpperCase()}`, sub: `The Boma Cafe Sandton · expected stock on ${nice(todaySA())} (records: opening count + in - out - till sales)`,
      cols: [{h: "Category", w: 18}, {h: "Item", w: 40}, {h: "Unit", w: 8}, {h: "Opening", t: "n", w: 10}, {h: "In", t: "n", w: 9}, {h: "Out", t: "n", w: 9}, {h: "Sold (till)", t: "n", w: 11}, {h: "Expected now", t: "n", w: 13}, {h: "Bottles / packs", w: 18}, {h: "Status", w: 22}],
      rows: rows.filter((r) => r.place_id === pl.id).map((r) => { const p = S.products.get(r.product_id);
        return [r.category || "", r.name, p ? p.unit : "", r.opening, r.qty_in, r.qty_out, r.sold, r.balance, qty(p, r.balance), r.st === "ok" ? "" : {v: PILL[r.st], s: r.st === "low" ? "low" : "out"}]; }),
    }));
    download(`Boma_Stock_${S.place === "all" ? "All_Places" : placeName(S.place).replace(/\W+/g, "_")}_${todaySA()}.xlsx`, sheets, "#xlmsg");
  };
}

// ---- MOVES
const TYPES = ["Delivery", "Transfer", "Waste/Breakage", "Staff use", "Owner use", "Correction in", "Correction out", "Return to supplier"];
async function pageMoves() {
  const to = todaySA(), from = addDays(to, -7);
  show(`
    ${S.admin ? `<details class="card" id="addcard"><summary class="hd"><h2>Add a move</h2><span class="meta">delivery, transfer, waste, staff or owner use</span></summary><form class="bd form" id="add">
      <label><span class="lbl">Day</span><input type="date" name="day" value="${to}" required></label>
      <label><span class="lbl">Type</span><select name="type">${TYPES.map((t) => `<option>${t}</option>`).join("")}</select></label>
      <label class="grow"><span class="lbl">Item</span><input name="item" list="items" required autocomplete="off" placeholder="Start typing the item name"><datalist id="items">${[...S.products.values()].filter((p) => p.active).map((p) => `<option value="${esc(p.name)}">`).join("")}</datalist></label>
      <label><span class="lbl">From</span><select name="from"><option value="">(outside: supplier, bought in)</option>${S.places.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>
      <label><span class="lbl">To</span><select name="to"><option value="">(gone: used, broken, returned)</option>${S.places.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>
      <label><span class="lbl">How many <span id="unit"></span></span><input name="qty" type="number" step="any" min="0" required></label>
      <label><span class="lbl">Who</span><input name="who" value="${esc(S.name)}"></label>
      <label class="grow"><span class="lbl">Notes (slip, reason)</span><input name="notes"></label>
      <div class="full"><button class="btn dark">Save the move</button> <span class="msg" id="addmsg"></span></div>
    </form></details>` : ""}
    <div class="bar">
      <label><span class="lbl">From day</span><input type="date" id="f" value="${from}"></label>
      <label><span class="lbl">To day</span><input type="date" id="t" value="${to}"></label>
      <label><span class="lbl">Place</span><select id="pl"><option value="">All places</option>${S.places.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>
      <label class="grow"><span class="lbl">Item</span><input type="search" id="mq" placeholder="Any item"></label>
      <button class="btn" id="mxl">Download Excel</button>
    </div><p class="msg" id="mmsg"></p><div id="mlist"></div>`);
  let list = [];
  const load = async () => {
    say("#mmsg", "Loading moves…");
    list = await all(() => db.from("movements").select("*").gte("day", $("#f").value).lte("day", $("#t").value).order("day", {ascending: false}).order("id", {ascending: false}));
    say("#mmsg", ""); draw();
  };
  const shown = () => { const pl = $("#pl").value, q = norm($("#mq").value);
    return list.filter((m) => (!pl || m.from_place === pl || m.to_place === pl) && (!q || norm((S.products.get(m.product_id) || {}).name).includes(q))); };
  const draw = () => {
    const rs = shown();
    $("#mlist").innerHTML = rs.length ? `<div class="scroll"><table><thead><tr><th>Day</th><th>Type</th><th>Item</th><th>From</th><th>To</th><th class="n">Qty</th><th>Who / notes</th><th></th></tr></thead><tbody>${rs.map((m) => { const p = S.products.get(m.product_id);
      return `<tr class="${m.void ? "void" : ""}"><td>${esc(nice(m.day))}</td><td>${esc(m.type)}</td><td>${esc(p ? p.name : m.product_id)}</td><td>${esc(placeName(m.from_place))}</td><td>${esc(placeName(m.to_place))}</td><td class="n">${esc(qty(p, m.qty))}</td><td><small>${esc([m.who, m.notes].filter(Boolean).join(" · "))}${m.void ? `<br><b>VOIDED</b> by ${esc(m.void_by)}: ${esc(m.void_reason)}` : ""}${m.source === "site" ? `<br><i>typed on the website by ${esc(m.created_by)}</i>` : ""}</small></td><td>${S.admin && !m.void ? `<button class="btn sm" data-void="${m.id}">Void</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>` : `<p class="msg">No moves for these filters.</p>`;
    document.querySelectorAll("[data-void]").forEach((b) => b.onclick = () => {
      const td = b.parentElement; td.innerHTML = `<form class="inline"><input placeholder="Why is it wrong?" required><button class="btn sm dark">Void</button></form>`;
      const f = td.querySelector("form"); f.querySelector("input").focus();
      f.onsubmit = async (e) => { e.preventDefault(); const {error} = await db.rpc("void_movement", {p_id: +b.dataset.void, p_reason: f.querySelector("input").value});
        if (error) say("#mmsg", error.message, true); else load(); };
    });
  };
  $("#f").onchange = load; $("#t").onchange = load; $("#pl").onchange = draw; $("#mq").oninput = draw;
  $("#mxl").onclick = () => download(`Boma_Moves_${$("#f").value}_to_${$("#t").value}.xlsx`, [{name: "Moves", title: "STOCK MOVES", sub: `The Boma Cafe Sandton · ${nice($("#f").value)} to ${nice($("#t").value)}`,
    cols: [{h: "Day", t: "d", w: 12}, {h: "Type", w: 16}, {h: "Item", w: 36}, {h: "From", w: 16}, {h: "To", w: 16}, {h: "Qty", t: "n", w: 9}, {h: "Unit", w: 8}, {h: "Who", w: 14}, {h: "Notes", w: 50}, {h: "Voided", w: 30}],
    rows: shown().map((m) => { const p = S.products.get(m.product_id); return [m.day, m.type, p ? p.name : m.product_id, placeName(m.from_place), placeName(m.to_place), +m.qty, p ? p.unit : "", m.who || "", m.notes || "", m.void ? `${m.void_by}: ${m.void_reason}` : ""]; })}], "#mmsg");
  if (S.admin) {
    const f = $("#add");
    f.item.oninput = () => { const p = S.byName.get(norm(f.item.value)); $("#unit").textContent = p ? `(${p.unit})` : ""; };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const p = S.byName.get(norm(f.item.value));
      if (!p) return say("#addmsg", "Pick the item from the list (the name must match the stock list).", true);
      if (!f.from.value && !f.to.value) return say("#addmsg", "Choose where it came from, where it went, or both.", true);
      if (f.from.value && f.from.value === f.to.value) return say("#addmsg", "From and To are the same place.", true);
      const {error} = await db.from("movements").insert({day: f.day.value, type: f.type.value, product_id: p.id, from_place: f.from.value || null, to_place: f.to.value || null, qty: +f.qty.value, who: f.who.value || null, notes: f.notes.value || null, source: "site"});
      if (error) return say("#addmsg", error.message, true);
      say("#addmsg", `Saved: ${qty(p, +f.qty.value)} ${p.name}.`); f.item.value = ""; f.qty.value = ""; f.notes.value = ""; load();
    };
  }
  load();
}

// ---- TILL
async function pageTill() {
  show(`
    ${S.admin ? `<div class="card"><div class="hd"><h2>Upload an Idealpos Item Sales report</h2><span class="meta">the same Excel file you export from the till</span></div><div class="bd">
      <p>Idealpos: Reports › Item Sales › export to Excel. Keep the <b>From</b> time the same as the last report (e.g. Monday 06:00) and the website takes off what was already booked.</p>
      <input type="file" id="file" accept=".xlsx"> <span class="msg" id="fmsg"></span>
      <div id="preview"></div></div></div>` : ""}
    <h3>Till reports booked</h3><div id="hist"><p class="msg">Loading…</p></div>`);
  if (S.admin) $("#file").onchange = (e) => e.target.files[0] && readTill(e.target.files[0]);
  drawHistory();
}
async function drawHistory() {
  const imps = await all(() => db.from("till_imports").select("*").order("created_at", {ascending: false}));
  $("#hist").innerHTML = imps.length ? `<div class="scroll"><table><thead><tr><th>Booked on day</th><th>Report</th><th class="n">Money</th><th class="n">Police comps</th><th>Status</th><th></th></tr></thead><tbody>${imps.map((i) => `
    <tr class="${i.status === "undone" ? "void" : ""}"><td>${esc(nice(i.business_day))}</td><td>${esc(i.file_name || "")}<br><small>from ${esc(niceTime(i.report_from))} to ${esc(niceTime(i.run_at))}${i.minus_import ? ` (earlier report #${i.minus_import} taken off)` : ""}</small></td>
    <td class="n">${i.till_total != null ? money(i.till_total) : ""}</td><td class="n">${i.comp_total ? money(i.comp_total) : ""}</td>
    <td>${esc(i.status === "posted" ? "Booked" : i.status === "undone" ? "Undone" : "Not booked")} <small>${esc(i.created_by)}${i.notes ? " · " + esc(i.notes) : ""}</small></td>
    <td><button class="btn sm" data-lines="${i.id}">Lines</button>${S.admin && i.status === "posted" ? ` <button class="btn sm" data-undo="${i.id}">Undo</button>` : ""}${S.admin && i.status === "draft" ? ` <button class="btn sm" data-drop="${i.id}">Remove</button>` : ""}</td></tr>`).join("")}</tbody></table></div><div id="lines"></div>` : `<p class="msg">No till reports booked on the website yet.</p>`;
  document.querySelectorAll("[data-lines]").forEach((b) => b.onclick = () => showLines(+b.dataset.lines));
  document.querySelectorAll("[data-drop]").forEach((b) => b.onclick = async () => { await db.from("till_imports").delete().eq("id", +b.dataset.drop); drawHistory(); });
  document.querySelectorAll("[data-undo]").forEach((b) => b.onclick = () => {
    const td = b.parentElement; td.innerHTML = `<form class="inline"><input placeholder="Why undo?" required><button class="btn sm dark">Undo</button></form>`;
    const f = td.querySelector("form"); f.querySelector("input").focus();
    f.onsubmit = async (e) => { e.preventDefault(); const {error} = await db.rpc("undo_till_import", {p_import: +b.dataset.undo, p_reason: f.querySelector("input").value});
      if (error) td.innerHTML = `<span class="msg bad">${esc(error.message)}</span>`; else drawHistory(); };
  });
}
async function showLines(id) {
  const ls = await all(() => db.from("sales_lines").select("*").eq("import_id", id).order("deducted").order("place_id"));
  const off = ls.filter((l) => l.deducted), not = ls.filter((l) => !l.deducted);
  $("#lines").innerHTML = `
    <h3>Not taken off stock (${not.length}) · ${money(not.reduce((a, l) => a + +l.amount, 0))}</h3>
    <div class="scroll"><table><thead><tr><th>Till item</th><th>Where</th><th class="n">Qty</th><th class="n">Money</th><th>Why</th></tr></thead><tbody>${not.map((l) => `<tr><td>${esc(l.till_item)}${l.comp ? ' <span class="pill check">police comp</span>' : ""}</td><td>${esc(l.place_text || "")}</td><td class="n">${fmtN(l.qty)}</td><td class="n">${money(l.amount)}</td><td><small>${esc(l.note || "")}</small></td></tr>`).join("")}</tbody></table></div>
    <h3>Taken off stock (${off.length} lines)</h3>
    <div class="scroll"><table><thead><tr><th>Place</th><th>Stock item</th><th class="n">Qty</th><th>Till item</th><th class="n">Money</th></tr></thead><tbody>${off.map((l) => { const p = S.products.get(l.product_id); return `<tr><td>${esc(placeName(l.place_id))}</td><td>${esc(p ? p.name : l.product_id)}</td><td class="n">${esc(qty(p, l.qty))}</td><td><small>${esc(l.till_item)}${l.comp ? " · police comp" : ""}</small></td><td class="n">${money(l.amount)}</td></tr>`; }).join("")}</tbody></table></div>`;
  $("#lines").scrollIntoView({behavior: "smooth"});
}

// read the Idealpos Item Sales .xlsx (no outside library)
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), files = {};
  let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("This is not an Excel (.xlsx) file.");
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), data = u8.subarray(start, start + csize);
    files[name] = async () => new TextDecoder().decode(method === 0 ? data : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    p += 46 + nl + xl + cl;
  }
  return files;
}
async function xlsxSheets(buf) {
  const f = await unzip(buf), X = (s) => new DOMParser().parseFromString(s, "application/xml");
  const shared = f["xl/sharedStrings.xml"] ? [...X(await f["xl/sharedStrings.xml"]()).getElementsByTagName("si")].map((si) => [...si.getElementsByTagName("t")].map((t) => t.textContent).join("")) : [];
  const wb = X(await f["xl/workbook.xml"]()), rels = X(await f["xl/_rels/workbook.xml.rels"]());
  const target = {}; for (const r of rels.getElementsByTagName("Relationship")) target[r.getAttribute("Id")] = r.getAttribute("Target");
  const out = {};
  for (const s of wb.getElementsByTagName("sheet")) {
    const rid = s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    let path = target[rid] || ""; path = path.startsWith("/") ? path.slice(1) : "xl/" + path.replace(/^\.\//, "");
    if (!f[path]) continue;
    const rows = [];
    for (const row of X(await f[path]()).getElementsByTagName("row")) {
      const cells = [];
      for (const c of row.getElementsByTagName("c")) {
        const ref = c.getAttribute("r") || "", col = ref.replace(/\d+/g, "").split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const t = c.getAttribute("t"), vEl = c.getElementsByTagName("v")[0];
        let val = t === "inlineStr" ? [...c.getElementsByTagName("t")].map((x) => x.textContent).join("") : vEl ? vEl.textContent : null;
        if (t === "s" && val != null) val = shared[+val]; else if (val != null && t !== "str" && t !== "inlineStr" && t !== "s" && val !== "" && !isNaN(+val)) val = +val;
        cells[col >= 0 ? col : cells.length] = val;
      }
      rows.push(cells);
    }
    out[s.getAttribute("name")] = rows;
  }
  return out;
}
function parseItemSales(sheets) {
  let from = null, lines = null;
  for (const rows of Object.values(sheets)) {
    for (const r of rows) for (const c of r || []) { const m = typeof c === "string" && c.match(/FILTERS:\s*From\s*(\d{4})\/(\d\d)\/(\d\d)\s+(\d\d:\d\d)/); if (m) from = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:00+02:00`; }
    if (!rows.some((r) => r && r[0] === "Items (incl modifiers):")) continue;
    lines = []; let grp = null, sec = null;
    for (const r of rows) {
      const a = r ? r[0] : null;
      if (a === "Items (incl modifiers):") { sec = "item"; continue; }
      if (a === "Modifiers:") { sec = "mod"; continue; }
      if (typeof a === "string" && a.endsWith(":") && a !== "Group Totals:" && a !== "Grand Totals:") sec = "stop";
      if (!sec || sec === "stop") continue;
      if (a && a !== "Group") grp = a;
      const it = r[1];
      if (typeof it !== "string" || it === "Item" || it.startsWith("Group Totals") || it.startsWith("Grand Totals")) continue;
      const vals = r.slice(2).filter((x) => x != null && x !== "");
      lines.push({section: sec, grp: (grp || "").trim(), till_item: it.trim(), qty: Number(r[2] || 0), amount: vals.length ? Number(vals[vals.length - 1]) || 0 : 0});
    }
  }
  if (!lines) throw new Error("This file has no 'Items (incl modifiers)' list. Export the Item Sales report from Idealpos.");
  return {from, lines};
}
async function readTill(file) {
  $("#preview").innerHTML = ""; say("#fmsg", "Reading the file…");
  try {
    const buf = await file.arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const dup = (await db.from("till_imports").select("id,status,business_day").eq("file_hash", hash)).data?.filter((d) => d.status !== "undone") || [];
    if (dup.length) return say("#fmsg", `This exact file was already uploaded (#${dup[0].id}, ${dup[0].status === "posted" ? "booked" : "not booked yet"}).`, true);
    const rep = parseItemSales(await xlsxSheets(buf));
    if (!rep.from) return say("#fmsg", "Could not find the FILTERS 'From' time on the report.", true);
    const [map, alias, posted] = await Promise.all([
      all(() => db.from("till_map").select("*")), all(() => db.from("till_alias").select("*")),
      all(() => db.from("till_imports").select("*").eq("status", "posted").order("run_at", {ascending: false}))]);
    const earlier = posted.filter((i) => Date.parse(i.report_from) === Date.parse(rep.from));
    const M = new Map(map.map((m) => [m.till_key, m])), A = new Map(alias.map((a) => [a.from_key, a.to_key]));
    const key = (s) => { const k = norm(s); return A.get(k) || k; };
    const prev = earlier[0] || null;
    // the last booked till report: warn about gaps or overlaps
    const last = posted[0];
    const delta = new Map();
    for (const l of rep.lines) { const k = l.section + "|" + key(l.till_item); const d = delta.get(k) || {...l, qty: 0, amount: 0}; d.qty += l.qty; d.amount += l.amount; delta.set(k, d); }
    if (prev) for (const l of await all(() => db.from("till_lines").select("*").eq("import_id", prev.id))) {
      const k = l.section + "|" + key(l.till_item); const d = delta.get(k) || {...l, qty: 0, amount: 0}; d.qty -= +l.qty; d.amount -= +l.amount; delta.set(k, d); }
    const lines = [...delta.values()].filter((l) => Math.abs(l.qty) > 1e-9 || Math.abs(l.amount) > 1e-9);
    const comp = (l) => /security blue/i.test(l.till_item + " " + l.grp);
    const desc = (l) => {
      const m = M.get(key(l.till_item.replace(/\s*security blue\s*/gi, " ")));
      if (l.qty < 0) return {ok: false, txt: "CHECK: the earlier report has more of this. Renamed on the till?"};
      if (!l.qty) return {ok: false, txt: "money only"};
      if (!m) return {ok: false, txt: "Not linked to a stock item yet"};
      if (m.skip_reason || !m.parts.length) return {ok: false, txt: m.skip_reason || "no stock items"};
      const where = {bar: "Main + Bus", bisou: "Bisou", kitchen: "Kitchen"}[m.place_kind];
      return {ok: true, txt: `${where}: ` + m.parts.map((p) => { const pr = S.products.get(p.product_id); return `${qty(pr, p.qty * l.qty)} ${pr ? pr.name : p.product_id}`; }).join(", ")};
    };
    const total = lines.reduce((a, l) => a + (comp(l) ? 0 : l.amount), 0), compT = lines.reduce((a, l) => a + (comp(l) ? l.amount : 0), 0);
    const ok = lines.filter((l) => desc(l).ok), notOk = lines.filter((l) => !desc(l).ok);
    say("#fmsg", "");
    const runDefault = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 16);
    let warn = "";
    if (prev) warn = `<p class="note">An earlier report with the same start (${esc(niceTime(prev.report_from))}) was booked up to ${esc(niceTime(prev.run_at))}. Only the sales after that are booked now.</p>`;
    else if (last && new Date(rep.from) < new Date(last.run_at)) warn = `<p class="note bad">Careful: this report starts ${esc(niceTime(rep.from))}, but sales up to ${esc(niceTime(last.run_at))} are already booked. Export it again starting at ${esc(niceTime(last.report_from))} (same start as before) or ${esc(niceTime(last.run_at))}.</p>`;
    else if (last && new Date(rep.from) > new Date(last.run_at) + 0) warn = `<p class="note">The last booked report ended ${esc(niceTime(last.run_at))}; this one starts ${esc(niceTime(rep.from))}. Sales in between are not in either report.</p>`;
    $("#preview").innerHTML = `
      <div class="sum"><div><span class="lbl">Report starts</span>${esc(niceTime(rep.from))}</div><div><span class="lbl">Money to book</span>${money(total)}</div><div><span class="lbl">Police comps (SECURITY BLUE)</span>${money(compT)}</div><div><span class="lbl">Lines</span>${ok.length} taken off stock · ${notOk.length} not</div></div>
      ${warn}
      <form class="form" id="post">
        <label><span class="lbl">When was the report run?</span><input type="datetime-local" name="run" value="${runDefault}" required></label>
        <label><span class="lbl">Book the sales on day</span><input type="date" name="day" value="${addDays(todaySA(), -1)}" required></label>
        <div class="full"><button class="btn dark" ${prev && false ? "disabled" : ""}>Book these sales</button> <span class="msg" id="pmsg"></span></div>
      </form>
      <h3>Not taken off stock (${notOk.length})</h3>
      <div class="scroll"><table><thead><tr><th>Till item</th><th>Group</th><th class="n">Qty</th><th class="n">Money</th><th>Why</th></tr></thead><tbody>${notOk.map((l) => `<tr><td>${esc(l.till_item)}${comp(l) ? ' <span class="pill check">police comp</span>' : ""}</td><td><small>${esc(l.grp)}</small></td><td class="n">${fmtN(l.qty)}</td><td class="n">${money(l.amount)}</td><td><small>${esc(desc(l).txt)}</small></td></tr>`).join("")}</tbody></table></div>
      <h3>Taken off stock (${ok.length})</h3>
      <div class="scroll"><table><thead><tr><th>Till item</th><th class="n">Qty</th><th class="n">Money</th><th>Comes off</th></tr></thead><tbody>${ok.map((l) => `<tr><td>${esc(l.till_item)}${comp(l) ? ' <span class="pill check">police comp</span>' : ""}</td><td class="n">${fmtN(l.qty)}</td><td class="n">${money(l.amount)}</td><td><small>${esc(desc(l).txt)}</small></td></tr>`).join("")}</tbody></table></div>`;
    $("#post").onsubmit = async (e) => {
      e.preventDefault(); const f = e.target; f.querySelector("button").disabled = true; say("#pmsg", "Booking…");
      const run = new Date(f.run.value + ":00+02:00").toISOString();
      const ins = await db.from("till_imports").insert({file_name: file.name, file_hash: hash, report_from: rep.from, run_at: run, business_day: f.day.value, minus_import: prev ? prev.id : null, source: "site"}).select().single();
      if (ins.error) { f.querySelector("button").disabled = false; return say("#pmsg", ins.error.message, true); }
      const id = ins.data.id;
      for (let i = 0; i < rep.lines.length; i += 500) {
        const {error} = await db.from("till_lines").insert(rep.lines.slice(i, i + 500).map((l) => ({...l, import_id: id})));
        if (error) { await db.from("till_imports").delete().eq("id", id); f.querySelector("button").disabled = false; return say("#pmsg", error.message, true); }
      }
      const res = await db.rpc("post_till_import", {p_import: id});
      if (res.error) { f.querySelector("button").disabled = false; return say("#pmsg", "Not booked: " + res.error.message + " (the upload is kept as 'Not booked'; remove it below and try again).", true); }
      say("#pmsg", `Booked: ${res.data.rows} stock lines, ${money(res.data.money)} sales, ${money(res.data.comp)} police comps, ${res.data.not_taken_off} lines not taken off stock.`);
      $("#file").value = ""; drawHistory();
    };
  } catch (e) { say("#fmsg", e.message, true); }
}

// ------------------------------------------------------------------ Excel download
async function download(filename, sheets, msgSel) {
  const blob = XL.book(sheets);
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  say(msgSel, "Downloaded " + filename + ".");
}

// ------------------------------------------------------------------ login (one sign in for the whole Boma site)
// A user name without "@" is name@register.thebomacafe.co.za (e.g. "managers").
const loginEmail = (s) => { s = s.trim().toLowerCase(); return s.includes("@") ? s : s.replace(/\s+/g, "") + "@register.thebomacafe.co.za"; };
function loginScreen(msg) {
  window.onhashchange = null;
  S.admin = false;
  $("#who").innerHTML = "";
  document.querySelector("nav.menu").hidden = true;
  show(`<form class="card login" id="login"><div class="hd"><h2>Sign in</h2></div><div class="bd form">
    <label class="full"><span class="lbl">User name or email</span><input type="text" name="email" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label class="full"><span class="lbl">Password</span><input type="password" name="pw" autocomplete="current-password" required></label>
    <div class="full"><button class="btn dark">Sign in</button></div>
    <div class="full"><span class="msg ${msg ? "bad" : ""}" id="lmsg">${esc(msg || "One sign in for Live stock, Stock database and Staff register.")}</span></div></div></form>`);
  $("#login").onsubmit = async (e) => {
    e.preventDefault(); say("#lmsg", "Signing in…");
    const {error} = await db.auth.signInWithPassword({email: loginEmail(e.target.email.value), password: e.target.pw.value});
    if (error) say("#lmsg", "Wrong user name or password.", true); else start();
  };
}
function noStockAccess() {
  $("#who").innerHTML = "";
  document.querySelector("nav.menu").hidden = true;
  show(`<div class="card login"><div class="hd"><h2>No stock access</h2></div><div class="bd">
    <p class="msg">This login opens the <a href="/stock/staff/">Staff register</a>, not the stock database.</p>
    <p><a class="btn dark" style="display:inline-block;text-decoration:none" href="/stock/staff/">Open the Staff register</a> <button class="btn" id="other">Sign in with another login</button></p></div></div>`);
  $("#other").onclick = async () => { try { localStorage.removeItem("boma_stock_pw"); } catch (e) {} await db.auth.signOut(); loginScreen(); };
}
async function start() {
  const {data} = await db.auth.getSession();
  if (!data.session) return loginScreen();
  S.me = data.session.user;
  try { await loadBase(); }
  catch (e) {
    if (e.message === "NO_ROLE") return noStockAccess();
    throw e;
  }
  document.querySelector("nav.menu").hidden = false;
  $("#batch-nav").hidden = !S.admin;
  $("#who").innerHTML = `${esc(S.name)} · ${S.admin ? "can book" : "view only"} · <button class="link" id="out">Sign out</button>`;
  $("#out").onclick = async () => { try { localStorage.removeItem("boma_stock_pw"); } catch (e) {} await db.auth.signOut(); loginScreen(); };
  window.onhashchange = route; route();
}
window.addEventListener("DOMContentLoaded", () => {
  if (!CFG.url || !CFG.anonKey) { document.querySelector("nav.menu").hidden = true; show(`<p class="msg">The stock database is not connected yet.</p>`); return; }
  db = (window.BOMA_FAKE_DB) || supabase.createClient(CFG.url, CFG.anonKey);
  start().catch((e) => show(`<p class="msg bad">Could not reach the stock database: ${esc(e.message)}</p>`));
});
