"use strict";

async function pageBatch() {
  const batchTypes = ["Delivery", "Transfer", "Waste/Breakage"];
  const places = S.places.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  const active = [...S.products.values()].filter((p) => p.active);
  const names = new Map();
  for (const p of active) names.set(norm(p.name), (names.get(norm(p.name)) || 0) + 1);
  const options = new Map(active.map((p) => [names.get(norm(p.name)) === 1 ? p.name : `${p.name} · ${p.id}`, p]));

  show(`
    <section class="card stock-batch">
      <div class="hd"><h2>Book stock batch</h2></div>
      <div class="bd">
        <p class="msg">Enter one delivery, transfer or wastage record at a time. Review the quantities before saving.</p>
        <form id="batch-form">
          <fieldset class="form batch-details" id="batch-details">
            <label><span class="lbl">Day</span><input type="date" name="day" value="${todaySA()}" required></label>
            <label><span class="lbl">Type</span><select name="type">${batchTypes.map((t) => `<option>${t}</option>`).join("")}</select></label>
            <label id="batch-from"><span class="lbl">From</span><select name="from"><option value="">Choose location</option>${places}</select></label>
            <label id="batch-to"><span class="lbl">To</span><select name="to"><option value="">Choose location</option>${places}</select></label>
            <label class="full"><span class="lbl" id="batch-ref-label">Supplier and slip number</span><input name="reference" placeholder="e.g. Ultra Liquors 3#073654" maxlength="120" required></label>
          </fieldset>
          <datalist id="batch-products">${[...options.keys()].map((label) => `<option value="${esc(label)}"></option>`).join("")}</datalist>
          <div id="batch-lines"></div>
          <div class="batch-actions">
            <button type="button" class="btn" id="batch-add">Add item</button>
            <button class="btn dark" id="batch-review-button">Review batch</button>
          </div>
        </form>
        <p class="msg" id="batch-status" role="status"></p>
        <div id="batch-review" hidden></div>
      </div>
    </section>`);

  const form = $("#batch-form");
  const fields = form.elements;
  const lines = $("#batch-lines");
  const status = $("#batch-status");
  const review = $("#batch-review");
  const add = $("#batch-add");
  const reviewButton = $("#batch-review-button", form);

  function updateType() {
    const usesFrom = fields.type.value !== "Delivery";
    const usesTo = fields.type.value !== "Waste/Breakage";
    $("#batch-from").hidden = !usesFrom;
    $("#batch-to").hidden = !usesTo;
    fields.from.required = usesFrom;
    fields.to.required = usesTo;
    $("#batch-ref-label").textContent = fields.type.value === "Delivery" ? "Supplier and slip number" : "Reference";
    fields.reference.placeholder = fields.type.value === "Delivery" ? "e.g. Ultra Liquors 3#073654" : "e.g. Transfer slip 42";
  }

  function invalidateReview() {
    review.hidden = true;
    review.replaceChildren();
    say(status, "");
  }

  function addLine(focus = false) {
    const row = document.createElement("fieldset");
    row.className = "batch-line";
    row.setAttribute("aria-label", "Stock item");
    row.innerHTML = `
      <label><span class="lbl">Item</span><input name="product" list="batch-products" placeholder="Choose a stock item" autocomplete="off" required></label>
      <label><span class="lbl">Quantity</span><input name="quantity" type="number" min="0.000001" step="any" inputmode="decimal" required></label>
      <label><span class="lbl">Unit</span><select name="measure"><option value="1">Stock unit</option></select></label>
      <button type="button" class="btn" data-remove>Remove<span class="sr-only"> item</span></button>`;
    const {product, measure} = row.elements;
    product.oninput = () => {
      const p = options.get(product.value.trim());
      const pack = perBottle(p);
      measure.replaceChildren(new Option(p ? p.unit : "Stock unit", "1"));
      if (pack > 1) measure.add(new Option(`${WORD[p.unit][0]} (${pack} ${p.unit})`, pack));
    };
    row.querySelector("[data-remove]").onclick = () => {
      if (lines.children.length === 1) return;
      row.remove();
      lines.firstElementChild.querySelector("[data-remove]").disabled = lines.children.length === 1;
      invalidateReview();
      add.focus();
    };
    lines.append(row);
    lines.firstElementChild.querySelector("[data-remove]").disabled = lines.children.length === 1;
    if (focus) product.focus();
  }

  function readRows() {
    const day = fields.day.value;
    const type = fields.type.value;
    const from = type === "Delivery" ? null : fields.from.value;
    const to = type === "Waste/Breakage" ? null : fields.to.value;
    const reference = fields.reference.value.trim().replace(/\s+/g, " ");
    if (!reference) throw new Error("Enter a reference so the batch can be checked for duplicates.");
    if (from === to) throw new Error("Choose different locations for From and To.");
    const keys = new Set();
    const rows = [...lines.children].map((row) => {
      const {product, measure, quantity} = row.elements;
      const p = options.get(product.value.trim());
      if (!p) throw new Error("Choose each product from the list.");
      if (keys.has(p.id)) throw new Error(`Combine both quantities for ${p.name} into one row.`);
      keys.add(p.id);
      const amount = Number(quantity.value) * Number(measure.value);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error(`Enter a positive quantity for ${p.name}.`);
      return {day, type, product_id: p.id, from_place: from, to_place: to, qty: amount, who: S.name || null, notes: reference, source: "site", batch_key: null};
    });
    rows[0].batch_key = JSON.stringify([day, type, from, to, norm(reference)]);
    return rows;
  }

  async function matchingMoves(rows) {
    const first = rows[0];
    const reference = norm(first.notes);
    const existing = await all(() => db.from("movements")
      .select("id, type, notes, from_place, to_place, batch_key, void")
      .eq("day", first.day)
      .order("id"));
    return existing.filter((m) => m.batch_key === first.batch_key || (
      !m.void && m.type === first.type && m.from_place === first.from_place && m.to_place === first.to_place &&
      (norm(m.notes) === reference || norm(m.notes).startsWith(reference + " ") || norm(m.notes).startsWith(reference + ":"))
    ));
  }

  function showReview(rows) {
    const first = rows[0];
    review.innerHTML = `
      <h3>Review batch</h3>
      <p>${esc([nice(first.day), first.type, placeName(first.from_place), placeName(first.to_place), first.notes].filter(Boolean).join(" · "))}</p>
      <ul>${rows.map((row) => {
        const p = S.products.get(row.product_id);
        return `<li>${esc(p.name)} · ${esc(qty(p, row.qty))}</li>`;
      }).join("")}</ul>
      <button type="button" class="btn dark" id="confirm-stock-batch">Book ${rows.length} ${rows.length === 1 ? "item" : "items"}</button>`;
    review.hidden = false;
    const confirm = $("#confirm-stock-batch", review);
    confirm.focus();
    confirm.onclick = async () => {
      confirm.disabled = true;
      setFormDisabled(true);
      say(status, "Booking batch…");
      try {
        const {error} = await db.from("movements").insert(rows);
        if (error?.code === "23505" && error.message.includes("movements_batch_key_key")) {
          invalidateReview();
          say(status, "This batch reference is already booked for this day and location. Check Moves before making another entry.", true);
          return;
        }
        if (error) throw new Error(error.message);
        invalidateReview();
        fields.reference.value = "";
        lines.replaceChildren();
        addLine();
        say(status, `Booked ${rows.length} ${rows.length === 1 ? "item" : "items"}. Open Moves to see the entries.`);
        setFormDisabled(false);
        fields.reference.focus();
      } catch (error) {
        say(status, `Could not confirm the booking. You can retry this batch with the same reference. ${error.message}`, true);
        confirm.disabled = false;
      } finally {
        setFormDisabled(false);
      }
    };
  }

  function setFormDisabled(disabled) {
    $("#batch-details", form).disabled = disabled;
    for (const row of lines.children) row.disabled = disabled;
    add.disabled = disabled;
    reviewButton.disabled = disabled;
  }

  add.onclick = () => {
    invalidateReview();
    addLine(true);
  };
  form.oninput = invalidateReview;
  fields.type.onchange = updateType;
  form.onsubmit = async (event) => {
    event.preventDefault();
    invalidateReview();
    let rows;
    try {
      rows = readRows();
      setFormDisabled(true);
      say(status, "Checking existing stock records…");
      const existing = await matchingMoves(rows);
      if (existing.length) {
        say(status, `This reference appears on existing stock moves (${existing.map((m) => "#" + m.id).join(", ")}). Check Moves before booking.`, true);
        return;
      }
      say(status, "");
      showReview(rows);
    } catch (error) {
      say(status, error.message, true);
    } finally {
      setFormDisabled(false);
    }
  };
  updateType();
  addLine();
}
