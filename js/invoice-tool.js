/* Free invoice generator (invoice-generator.html).
 *
 * Ported from LedgrFlow's invoice skeleton (docs/html/invoice-skeleton.html in
 * the LedgrFlow repo), the same design LedgrFlow's own invoice PDF is built
 * from, so an invoice made here looks like one made in the app.
 *
 * Everything stays in the browser: nothing typed here is sent anywhere. The
 * site's security policy allows scripts from this site only, so there are no
 * inline handlers or inline styles; jsPDF is served from js/vendor/.
 *
 * Like LedgrFlow, the document follows VAT registration: a VAT vendor issues
 * a Tax Invoice with VAT shown, anyone else an Invoice with no VAT line.
 */
(function () {
  "use strict";

  const root = document.getElementById("it-form");
  if (!root) return;

  const g = (id) => document.getElementById(id);

  // The small line at the foot of every invoice made here.
  const FOOTER_TEXT = "Created free with LedgrFlow \u00b7 ledgrflow.co.za";
  const FOOTER_URL = "https://ledgrflow.co.za";

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const FIELD_IDS = ["co-name", "co-reg", "co-vatreg", "co-vat", "co-street", "co-suburb", "co-city", "co-post", "co-email", "co-phone", "doc-title", "stamp", "inv-num", "orig-inv", "cn-reason", "inv-date", "inv-due", "cl-name", "cl-street", "cl-suburb", "cl-city", "cl-post", "cl-vat", "cl-email", "price-mode", "vat-pct", "disc-val", "disc-type", "amt-paid", "bank-name", "bank-branch", "bank-acct-name", "bank-acct-num", "bank-ref", "inv-notes"];

  // An address is typed in parts and printed as lines: street, suburb, then city and code.
  const ADDRESS_PARTS = ["street", "suburb", "city", "post"];
  const addressLines = (who) => {
    const [street, suburb, city, post] = ADDRESS_PARTS.map((p) => trimmed(`${who}-${p}`));
    return [street, suburb, [city, post].filter(Boolean).join(", ")].filter(Boolean);
  };
  const hasAddress = (who) => !!(trimmed(`${who}-street`) && trimmed(`${who}-city`));

  // How a line is taxed: at the standard rate, zero-rated or exempt.
  const VAT_KINDS = { std: "Standard", zero: "Zero-rated", exempt: "Exempt" };
  const newItem = () => ({ desc: "", qty: 1, price: 0, vat: "std" });
  let items = [newItem()];
  let logoData = null;
  let accent = "#000000";
  let clients = [];
  let lastInvNum = g("inv-num").value;

  // Each document type has its own number run, as in LedgrFlow (INV-0001, CN-0001).
  // Tax invoices and plain invoices share INV. A number the person typed is left alone.
  const PREFIX = { "Tax Invoice": "INV", Invoice: "INV", "Pro Forma Invoice": "PF", "Credit Note": "CN" };
  const nextSeq = { INV: 1, PF: 1, CN: 1 };
  const autoNumber = (type) => {
    const p = PREFIX[type] || "INV";
    return `${p}-${String(nextSeq[p]).padStart(4, "0")}`;
  };
  let numberIsAuto = g("inv-num").value === autoNumber(g("doc-title").value);
  let lastDocType = g("doc-title").value;

  // The starting note asks for payment, which doesn't fit a credit note.
  let INVOICE_NOTE = g("inv-notes").value;
  const CREDIT_NOTE_NOTE = "This credit note reduces the amount you owe us by the total shown.";

  // The payment note says the terms the dates give, until the person rewrites it.
  function noteForDates() {
    const from = val("inv-date"), to = val("inv-due");
    const days = from && to ? Math.round((new Date(to + "T12:00:00") - new Date(from + "T12:00:00")) / 86400000) : null;
    const when = days === null || days < 0 ? "" : days === 0 ? "Payment is due on the invoice date. " : `Payment is due within ${days} day${days === 1 ? "" : "s"} of the invoice date. `;
    return `${when}Please use the invoice number as your payment reference. Thank you for your business.`;
  }

  function followDueDate() {
    const next = noteForDates();
    if (g("inv-notes").value === INVOICE_NOTE) g("inv-notes").value = next;
    INVOICE_NOTE = next;
  }

  function followDocType() {
    const type = val("doc-title");
    if (type === lastDocType) return;
    const notes = g("inv-notes");
    if (type === "Credit Note" && notes.value === INVOICE_NOTE) notes.value = CREDIT_NOTE_NOTE;
    else if (lastDocType === "Credit Note" && notes.value === CREDIT_NOTE_NOTE) notes.value = INVOICE_NOTE;
    lastDocType = type;
    if (!numberIsAuto) return;
    const next = autoNumber(type);
    if (g("bank-ref").value === g("inv-num").value) g("bank-ref").value = next;
    g("inv-num").value = next;
    lastInvNum = next;
  }

  const isCreditNote = () => val("doc-title") === "Credit Note";

  // ---------- Helpers ----------

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function multiline(s) {
    return esc(s).replace(/\n/g, "<br>");
  }

  function val(id) {
    return g(id).value;
  }

  function trimmed(id) {
    return g(id).value.trim();
  }

  function num(id) {
    return parseFloat(g(id).value) || 0;
  }

  function fmtDate(v) {
    if (!v) return "";
    const [y, m, d] = String(v).split("-");
    if (!y || !m || !d) return String(v);
    return `${parseInt(d, 10)} ${MONTHS[parseInt(m, 10) - 1] || ""} ${y}`.trim();
  }

  // Whole cents, so every line, the VAT and the totals add up as printed.
  const cents = (n) => Math.round((Number(n) || 0) * 100 + (n < 0 ? -1e-6 : 1e-6)) / 100;
  const lineAmount = (it) => cents((Number(it.qty) || 0) * (Number(it.price) || 0));
  const mixedVat = () => isVatVendor() && items.some((it) => it.vat !== "std");
  const vatLabel = (it) => (it.vat === "std" ? `${num("vat-pct")}%` : it.vat === "zero" ? "0%" : "Exempt");

  // South African format, as LedgrFlow prints it: R 5 000.00, negatives in brackets.
  function money(n) {
    const v = Math.round(Math.abs(Number(n) || 0) * 100) / 100;
    const [intPart, dec] = v.toFixed(2).split(".");
    const s = `${intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}.${dec}`;
    return n < 0 ? `(R ${s})` : `R ${s}`;
  }

  function localISO(d) {
    const p = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function isVatVendor() {
    return val("co-vatreg") === "yes";
  }

  function setStatus(el, text, isError) {
    el.textContent = text;
    el.classList.toggle("is-error", !!isError);
  }

  // ---------- Totals ----------

  // A discount comes off every line in proportion, so the VAT falls with it.
  function computeTotals() {
    const entered = cents(items.reduce((s, it) => s + lineAmount(it), 0));
    const vat = isVatVendor();
    const vatPct = vat ? num("vat-pct") : 0;
    const discRaw = num("disc-val");
    const discAmt = cents(val("disc-type") === "%" ? (entered * discRaw) / 100 : discRaw);
    const afterDisc = cents(entered - discAmt);
    const mode = vat ? val("price-mode") : "excl";
    const standard = items.reduce((s, it) => s + (vat && it.vat === "std" ? lineAmount(it) : 0), 0);
    const taxed = entered ? (standard / entered) * afterDisc : 0;
    const vatAmt = cents(mode === "incl" ? (taxed * vatPct) / (100 + vatPct) : (taxed * vatPct) / 100);
    const total = mode === "incl" ? afterDisc : cents(afterDisc + vatAmt);
    const paid = val("doc-title") === "Credit Note" ? 0 : cents(num("amt-paid"));
    return { entered, discAmt, vatAmt, total, paid, balance: cents(total - paid), mode, vatPct, vat, charged: vat && vatPct > 0 && standard > 0 };
  }

  function totalRows(t) {
    const rows = [[`Subtotal${t.mode === "incl" ? " (incl VAT)" : ""}`, money(t.entered), false]];
    if (t.discAmt) rows.push(["Discount", money(-t.discAmt), false]);
    if (t.vat) rows.push([`VAT (${t.vatPct}%)${t.mode === "incl" ? " included" : ""}`, money(t.vatAmt), false]);
    if (t.paid > 0) {
      rows.push(["Total", money(t.total), false]);
      rows.push(["Less: amount paid", money(-t.paid), false]);
      rows.push(["Balance due", money(t.balance), true]);
    } else {
      rows.push([isCreditNote() ? "Total credit" : "Total", money(t.total), true]);
    }
    return rows;
  }

  // ---------- SARS tax invoice check ----------

  function updateChecks(t) {
    const list = g("check-list");
    const title = val("doc-title");
    if (!t.vat) {
      list.innerHTML = "";
      return;
    }
    if (title === "Credit Note") {
      const cn = [];
      const cnVat = trimmed("co-vat");
      cn.push([true, "Shows the words Credit Note"]);
      cn.push([/^4\d{9}$/.test(cnVat), cnVat ? "Your VAT number" : "Add your VAT number"]);
      cn.push([!!(trimmed("co-name") && hasAddress("co")), "Your business name and address"]);
      cn.push([!!(trimmed("cl-name") && hasAddress("cl")), "Your customer's name and address"]);
      cn.push([!!trimmed("cl-vat"), "Your customer's VAT number, if they're a VAT vendor"]);
      cn.push([!!val("inv-date"), "The date it was issued"]);
      cn.push([!!trimmed("orig-inv"), "The original invoice number, so the sale it corrects can be found"]);
      cn.push([!!trimmed("cn-reason"), "A short reason for the credit"]);
      cn.push([t.charged, t.charged ? "The credit amount and the VAT on it" : "No VAT on this credit: only right if the original sale had none"]);
      list.innerHTML = cn.map(([ok, text]) => `<div class="inv-check ${ok ? "ok" : "warn"}">${esc(text)}</div>`).join("");
      return;
    }
    if (title !== "Tax Invoice") {
      list.innerHTML = `<div class="inv-check warn">Set the document to Tax Invoice or Credit note to check it against SARS rules.</div>`;
      return;
    }
    const checks = [];
    const vatNo = trimmed("co-vat");
    const vatOk = /^4\d{9}$/.test(vatNo);
    checks.push([true, "Shows the words Tax Invoice"]);
    checks.push([vatOk, !vatNo ? "Add your VAT number" : vatOk ? "Your VAT number" : "Your VAT number looks unusual: SA VAT numbers are 10 digits starting with 4"]);
    checks.push([!!(trimmed("co-name") && hasAddress("co")), "Your business name and address"]);
    checks.push([!!trimmed("inv-num"), "An invoice number"]);
    checks.push([!!val("inv-date"), "The date it was issued"]);
    const itemsOk = items.length > 0 && items.every((it) => String(it.desc).trim() && it.qty > 0);
    checks.push([itemsOk, "A description and quantity on every line"]);
    checks.push([t.charged, t.charged ? "The VAT charged" : "No VAT is charged: only right if every line is zero-rated or exempt"]);
    if (t.total > 5000) {
      checks.push([!!(trimmed("cl-name") && hasAddress("cl")), "Your customer's name and address (needed over R5 000)"]);
      checks.push([!!trimmed("cl-vat"), "Your customer's VAT number (needed over R5 000 if they're a VAT vendor)"]);
    }
    list.innerHTML = checks.map(([ok, text]) => `<div class="inv-check ${ok ? "ok" : "warn"}">${esc(text)}</div>`).join("");
  }

  // The four boxes across the top: what they hold depends on the document.
  function metaCols(t) {
    if (isCreditNote()) {
      return [
        ["Issue date", fmtDate(val("inv-date")) || "-", false],
        ["Original invoice", trimmed("orig-inv") || "-", false],
        ["Credit note ref", trimmed("inv-num") || "-", false],
        ["Credit amount", money(t.total), true],
      ];
    }
    return [
      ["Issue date", fmtDate(val("inv-date")) || "-", false],
      ["Due date", fmtDate(val("inv-due")) || "-", false],
      ["Invoice ref", trimmed("inv-num") || "-", false],
      [t.paid > 0 ? "Balance due" : "Amount due", money(t.balance), true],
    ];
  }

  // ---------- Live preview ----------

  function render() {
    const t = computeTotals();
    root.classList.toggle("it-novat", !t.vat);
    document.querySelector(".it-preview-col").classList.toggle("it-novat", !t.vat);

    const docTitle = (val("doc-title") || "Invoice").toUpperCase();
    const coName = trimmed("co-name");
    const invNum = trimmed("inv-num");
    const cn = isCreditNote();
    root.classList.toggle("it-cn", cn);
    const stamp = cn ? "" : val("stamp");
    const placeholder = (s, fallback) => (s ? esc(s) : `<span class="inv-muted">${fallback}</span>`);

    const fromLines = [];
    if (trimmed("co-reg")) fromLines.push(`Reg: ${esc(trimmed("co-reg"))}`);
    if (t.vat) fromLines.push(`VAT: ${placeholder(trimmed("co-vat"), "Your VAT number")}`);
    fromLines.push(addressLines("co").length ? multiline(addressLines("co").join("\n")) : `<span class="inv-muted">Your address</span>`);
    const contact = [trimmed("co-email"), trimmed("co-phone")].filter(Boolean).map(esc).join(" &nbsp;|&nbsp; ");
    if (contact) fromLines.push(contact);

    const toLines = [addressLines("cl").length ? multiline(addressLines("cl").join("\n")) : `<span class="inv-muted">Customer address</span>`];
    if (t.vat && trimmed("cl-vat")) toLines.push(`VAT: ${esc(trimmed("cl-vat"))}`);
    if (trimmed("cl-email")) toLines.push(esc(trimmed("cl-email")));

    const rows = totalRows(t)
      .map(([label, v, grand]) => `<div class="inv-totals-row${grand ? " grand" : ""}"><span>${esc(label)}</span><span>${esc(v)}</span></div>`)
      .join("");

    // The VAT column shows when the lines are not all taxed alike.
    const mixed = mixedVat();
    const lineRows = items
      .map((it) => `<tr><td>${esc(it.desc) || '<span class="inv-muted">Description</span>'}</td><td>${esc(it.qty)}</td><td>${esc(money(it.price))}</td>${mixed ? `<td>${esc(vatLabel(it))}</td>` : ""}<td>${esc(money(lineAmount(it)))}</td></tr>`)
      .join("");

    let html = "";
    if (stamp) html += `<div class="inv-stamp ${stamp}">${stamp === "paid" ? "PAID" : "OVERDUE"}</div>`;
    html += `<div class="inv-header"><div>${
      logoData ? `<img src="${esc(logoData)}" class="inv-logo" alt="">` : `<div class="inv-word">${placeholder(coName, "Your Business")}</div>`
    }</div><div class="inv-title-block"><div class="inv-word${docTitle.length > 11 ? " small" : ""}">${esc(docTitle)}</div><div class="inv-number">${esc(invNum)}</div></div></div>`;
    html += `<div class="inv-parties"><div>${logoData ? `<div class="inv-from-name">${placeholder(coName, "Your Business")}</div>` : ""}<div class="inv-detail">${fromLines.join("<br>")}</div></div>`;
    html += `<div class="inv-to"><div class="inv-to-label">${cn ? "Credited to" : "Billed to"}</div><div class="inv-to-name">${placeholder(trimmed("cl-name"), "Customer name")}</div><div class="inv-detail">${toLines.join("<br>")}</div></div></div>`;
    html += `<div class="inv-meta-strip">${metaCols(t)
      .map(([k, v, hl]) => `<div><div class="inv-meta-key">${esc(k)}</div><div class="inv-meta-val${hl ? " highlight" : ""}">${esc(v)}</div></div>`)
      .join("")}</div>`;
    if (cn && trimmed("cn-reason")) html += `<div class="inv-reason"><strong>Reason:</strong> ${esc(trimmed("cn-reason"))}</div>`;
    html += `<table class="inv-lines"><thead><tr><th>Description</th><th>Qty</th><th>Unit price</th>${mixed ? "<th>VAT</th>" : ""}<th>Amount</th></tr></thead><tbody>${lineRows}</tbody></table>`;
    html += `<div class="inv-totals-wrap"><div class="inv-totals">${rows}</div></div>`;
    if (!cn && (trimmed("bank-name") || trimmed("bank-acct-num"))) {
      html += `<div class="inv-bank"><strong>Payment details</strong><br>Bank: ${esc(trimmed("bank-name"))} &nbsp;|&nbsp; Branch code: ${esc(trimmed("bank-branch"))}<br>Account name: ${esc(trimmed("bank-acct-name"))} &nbsp;|&nbsp; Account number: ${esc(trimmed("bank-acct-num"))}<br>Reference: <strong>${esc(trimmed("bank-ref"))}</strong></div>`;
    }
    if (trimmed("inv-notes")) html += `<div class="inv-notes">${multiline(trimmed("inv-notes"))}</div>`;
    html += `<div class="inv-footer">${esc(FOOTER_TEXT)}</div>`;

    const preview = g("invoice-preview");
    preview.style.setProperty("--inv-accent", accent);
    preview.innerHTML = html;
    updateChecks(t);
  }

  // ---------- VAT registration ----------

  function syncVatRegistration() {
    const vat = isVatVendor();
    const sel = g("doc-title");
    const taxOpt = sel.querySelector('option[value="Tax Invoice"]');
    taxOpt.disabled = !vat;
    if (!vat && sel.value === "Tax Invoice") sel.value = "Invoice";
    if (vat && sel.value === "Invoice") sel.value = "Tax Invoice";
  }

  // ---------- Line items ----------

  function renderItemInputs() {
    const c = g("items-container");
    c.innerHTML = items
      .map(
        (it, i) => `<div class="it-item" data-i="${i}">
          <input class="fc it-desc" type="text" data-k="desc" placeholder="What you supplied" aria-label="Line ${i + 1} description" value="${esc(it.desc)}">
          <label class="it-mini">Qty<input class="fc" type="number" data-k="qty" min="0" step="any" aria-label="Line ${i + 1} quantity" value="${esc(it.qty)}"></label>
          <label class="it-mini">Unit price (R)<input class="fc" type="number" data-k="price" min="0" step="0.01" aria-label="Line ${i + 1} unit price in rand" placeholder="0.00" value="${it.price ? esc(it.price) : ""}"></label>
          <label class="it-mini it-vat-only">VAT<select class="fc" data-k="vat" aria-label="Line ${i + 1} VAT">${Object.entries(VAT_KINDS).map(([k, l]) => `<option value="${k}"${it.vat === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
          <button type="button" class="it-remove" data-remove="${i}" aria-label="Remove line ${i + 1}">&times;</button>
        </div>`
      )
      .join("");
  }

  g("items-container").addEventListener("input", (e) => {
    const row = e.target.closest(".it-item");
    const k = e.target.dataset.k;
    if (!row || !k) return;
    const it = items[Number(row.dataset.i)];
    it[k] = k === "desc" || k === "vat" ? e.target.value : parseFloat(e.target.value) || 0;
    render();
  });

  g("items-container").addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove]");
    if (!b) return;
    items.splice(Number(b.dataset.remove), 1);
    if (!items.length) items.push(newItem());
    renderItemInputs();
    render();
  });

  g("item-add").addEventListener("click", () => {
    items.push(newItem());
    renderItemInputs();
    render();
    const rows = g("items-container").querySelectorAll(".it-desc");
    rows[rows.length - 1].focus();
  });

  // ---------- Logo ----------

  function showLogo() {
    const img = g("it-logo-img");
    if (logoData) {
      img.src = logoData;
      img.hidden = false;
      g("it-logo-text").hidden = true;
      g("it-logo-clear").hidden = false;
    } else {
      img.removeAttribute("src");
      img.hidden = true;
      g("it-logo-text").hidden = false;
      g("it-logo-clear").hidden = true;
    }
  }

  g("it-logo-pick").addEventListener("click", () => g("it-logo-input").click());
  g("it-logo-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      logoData = reader.result;
      showLogo();
      render();
    };
    reader.readAsDataURL(file);
  });
  g("it-logo-clear").addEventListener("click", () => {
    logoData = null;
    g("it-logo-input").value = "";
    showLogo();
    render();
  });

  // ---------- Brand colour ----------

  g("accent-picker").addEventListener("input", (e) => {
    accent = e.target.value;
    g("accent-hex").value = accent.toUpperCase();
    render();
  });
  g("accent-hex").addEventListener("input", (e) => {
    const v = e.target.value.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(v)) {
      accent = v;
      g("accent-picker").value = v.toLowerCase();
      render();
    }
  });

  // ---------- Customers (kept for this visit, and in a saved details file) ----------

  function refreshClientSelect() {
    const sel = g("client-select");
    sel.innerHTML = '<option value="">Pick a customer</option>' + clients.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join("");
  }

  g("client-save").addEventListener("click", () => {
    const name = trimmed("cl-name");
    if (!name) {
      g("cl-name").focus();
      return;
    }
    const client = { name, ...Object.fromEntries(ADDRESS_PARTS.map((p) => [p, val(`cl-${p}`)])), vat: val("cl-vat"), email: val("cl-email") };
    const at = clients.findIndex((c) => c.name === name);
    if (at >= 0) clients[at] = client;
    else clients.push(client);
    refreshClientSelect();
    g("client-select").value = String(at >= 0 ? at : clients.length - 1);
  });

  g("client-select").addEventListener("change", (e) => {
    const c = clients[e.target.value];
    if (!c) return;
    g("cl-name").value = c.name;
    ADDRESS_PARTS.forEach((p) => (g(`cl-${p}`).value = c[p]));
    g("cl-vat").value = c.vat;
    g("cl-email").value = c.email;
    render();
  });

  g("client-remove").addEventListener("click", () => {
    const i = g("client-select").value;
    if (i === "" || !clients[i]) return;
    clients.splice(Number(i), 1);
    refreshClientSelect();
  });

  // ---------- Invoice number follows into the payment reference ----------

  g("inv-num").addEventListener("input", (e) => {
    if (g("bank-ref").value === lastInvNum) g("bank-ref").value = e.target.value;
    lastInvNum = e.target.value;
    numberIsAuto = e.target.value === autoNumber(val("doc-title"));
  });

  // ---------- Saving files ----------

  /* SAVE-START */
  function saveBlob(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return Promise.resolve(true);
  }
  /* SAVE-END */

  function safeName(s, fallback) {
    return (s || fallback).replace(/[\\/:*?"<>|]/g, "-");
  }

  // ---------- Saved details file ----------

  function bumpNumber(s) {
    const m = String(s).match(/^(.*?)(\d+)(\D*)$/);
    if (!m) return null;
    return m[1] + String(parseInt(m[2], 10) + 1).padStart(m[2].length, "0") + m[3];
  }

  g("draft-save").addEventListener("click", () => {
    const state = { tool: "aandt-invoice-generator", version: 1, fields: {}, items, accent, logoData, clients };
    FIELD_IDS.forEach((id) => (state.fields[id] = g(id).value));
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    saveBlob(blob, `${safeName(trimmed("inv-num"), "invoice")}-details.json`).then(
      (ok) => ok && setStatus(g("draft-status"), "Details saved to your device."),
      () => setStatus(g("draft-status"), "The details file wasn't saved.", true)
    );
  });

  g("draft-load").addEventListener("click", () => g("draft-input").click());

  g("draft-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const state = JSON.parse(reader.result);
        if (!state || typeof state !== "object" || !state.fields) throw new Error("not a details file");
        FIELD_IDS.forEach((id) => {
          if (id in state.fields && typeof state.fields[id] === "string") g(id).value = state.fields[id];
        });
        if (Array.isArray(state.items) && state.items.length) {
          items = state.items.map((it) => ({ desc: String(it.desc || ""), qty: Number(it.qty) || 0, price: Number(it.price) || 0, vat: VAT_KINDS[it.vat] ? it.vat : "std" }));
        }
        if (Array.isArray(state.clients)) {
          clients = state.clients.filter((c) => c && c.name).map((c) => ({ name: String(c.name), ...Object.fromEntries(ADDRESS_PARTS.map((p) => [p, String(c[p] || "")])), vat: String(c.vat || ""), email: String(c.email || "") }));
        }
        if (typeof state.accent === "string" && /^#[0-9A-Fa-f]{6}$/.test(state.accent)) {
          accent = state.accent;
          g("accent-picker").value = accent.toLowerCase();
          g("accent-hex").value = accent.toUpperCase();
        }
        logoData = typeof state.logoData === "string" && state.logoData.startsWith("data:image/") ? state.logoData : null;
        showLogo();
        lastInvNum = g("inv-num").value;
        lastDocType = val("doc-title");
        INVOICE_NOTE = noteForDates();
        numberIsAuto = false;
        refreshClientSelect();
        syncVatRegistration();
        renderItemInputs();
        render();
        offerNextNumber();
      } catch (err) {
        setStatus(g("draft-status"), "That file couldn't be read. Load a details file saved from this tool.", true);
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  function offerNextNumber() {
    const status = g("draft-status");
    const next = bumpNumber(g("inv-num").value);
    setStatus(status, "Details loaded.");
    if (!next) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "it-small-btn";
    b.textContent = `Use the next number, ${next}`;
    b.addEventListener("click", () => {
      if (g("bank-ref").value === g("inv-num").value) g("bank-ref").value = next;
      g("inv-num").value = next;
      lastInvNum = next;
      numberIsAuto = false;
      render();
      setStatus(status, `Now on ${next}.`);
    });
    status.appendChild(b);
  }

  // ---------- PDF (the same drawing as LedgrFlow's invoice PDF) ----------

  function hexToRgb(h) {
    const x = h.replace("#", "");
    return [parseInt(x.substr(0, 2), 16), parseInt(x.substr(2, 2), 16), parseInt(x.substr(4, 2), 16)];
  }

  function tint(rgb, f) {
    return rgb.map((c) => Math.round(c + (255 - c) * f));
  }

  function pdfSafe(s) {
    return String(s).replace(/[\u202F\u00A0]/g, " ");
  }

  function loadLogoForPdf() {
    return new Promise((resolve) => {
      if (!logoData) return resolve(null);
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || 600;
          const h = img.naturalHeight || 200;
          const scale = Math.min(2, 1200 / w);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve({ data: canvas.toDataURL("image/png"), w, h });
        } catch (e) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = logoData;
    });
  }

  function buildPdf(logo) {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const ML = 18, MR = 18, MT = 18, MB = 20, PW = 210, PH = 297;
    const CW = PW - ML - MR, RX = PW - MR;
    const acc = hexToRgb(accent);
    const DARK = [22, 26, 31], GRAY = [105, 112, 120], LIGHT = [165, 170, 177];
    const HAIR = [238, 238, 240], RULE = [225, 226, 229];
    const t = computeTotals();
    const docTitle = (val("doc-title") || "Invoice").toUpperCase();
    const invNum = trimmed("inv-num");
    const cn = isCreditNote();
    const stamp = cn ? "" : val("stamp");
    const mixed = mixedVat();
    const QX = mixed ? 105 : 122, PX = mixed ? 132 : 150; // room for the VAT column
    let y = MT;

    function drawTableHeader() {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(6.3); pdf.setTextColor(...LIGHT);
      pdf.text("DESCRIPTION", ML + 1, y + 3);
      pdf.text("QTY", ML + QX, y + 3, { align: "right" });
      pdf.text("UNIT PRICE", ML + PX, y + 3, { align: "right" });
      if (mixed) pdf.text("VAT", ML + 150, y + 3, { align: "right" });
      pdf.text("AMOUNT", RX - 1, y + 3, { align: "right" });
      pdf.setDrawColor(...RULE); pdf.setLineWidth(0.3);
      pdf.line(ML, y + 5.2, RX, y + 5.2);
      y += 9;
    }

    function ensureSpace(h, redrawTableHeader) {
      if (y + h > PH - MB) {
        pdf.addPage();
        y = MT;
        if (redrawTableHeader) drawTableHeader();
      }
    }

    // Header
    let leftBottom = y;
    if (logo) {
      const aspect = logo.w / logo.h;
      let h = 15, w = h * aspect;
      if (w > 60) { w = 60; h = w / aspect; }
      pdf.addImage(logo.data, "PNG", ML, y, w, h);
      leftBottom = y + h;
    } else {
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(16); pdf.setTextColor(...acc);
      const nameLines = pdf.splitTextToSize(pdfSafe(trimmed("co-name") || "Your Business"), 95);
      pdf.text(nameLines, ML, y + 6);
      leftBottom = y + 6 + (nameLines.length - 1) * 6.5;
    }
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(docTitle.length > 11 ? 15 : 19); pdf.setTextColor(...acc);
    pdf.text(pdfSafe(docTitle), RX, y + 6, { align: "right" });
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(...GRAY);
    pdf.text(pdfSafe(invNum), RX, y + 12, { align: "right" });
    y = Math.max(leftBottom, y + 12) + 10;

    // Stamp
    if (stamp) {
      const label = stamp === "paid" ? "PAID" : "OVERDUE";
      const col = stamp === "paid" ? [30, 125, 60] : [192, 57, 43];
      const cx = PW / 2, cy = MT + 32, ang = 10;
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(17);
      const tw = pdf.getTextWidth(label);
      try { pdf.setGState(new pdf.GState({ opacity: 0.75 })); } catch (e) { /* older viewers */ }
      pdf.setTextColor(...col);
      pdf.text(label, cx, cy + 2, { align: "center", angle: ang });
      const w = tw + 12, h = 11, a = (-ang * Math.PI) / 180;
      const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([dx, dy]) => [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]);
      pdf.setDrawColor(...col); pdf.setLineWidth(0.8);
      for (let i = 0; i < 4; i++) {
        const [x1, y1] = corners[i], [x2, y2] = corners[(i + 1) % 4];
        pdf.line(x1, y1, x2, y2);
      }
      try { pdf.setGState(new pdf.GState({ opacity: 1 })); } catch (e) { /* older viewers */ }
    }

    // Parties
    const LH = 4.1;
    const leftLines = [];
    if (logo && trimmed("co-name")) leftLines.push({ text: trimmed("co-name"), bold: true, size: 9.5, color: DARK });
    if (trimmed("co-reg")) leftLines.push({ text: `Reg: ${trimmed("co-reg")}` });
    if (t.vat && trimmed("co-vat")) leftLines.push({ text: `VAT: ${trimmed("co-vat")}` });
    addressLines("co").forEach((l) => leftLines.push({ text: l }));
    const contact = [trimmed("co-email"), trimmed("co-phone")].filter(Boolean).join("  |  ");
    if (contact) leftLines.push({ text: contact });

    const rightLines = [{ text: cn ? "CREDITED TO" : "BILLED TO", size: 6.5, color: LIGHT, bold: true }];
    rightLines.push({ text: trimmed("cl-name"), bold: true, size: 9.5, color: DARK });
    addressLines("cl").forEach((l) => rightLines.push({ text: l }));
    if (t.vat && trimmed("cl-vat")) rightLines.push({ text: `VAT: ${trimmed("cl-vat")}` });
    if (trimmed("cl-email")) rightLines.push({ text: trimmed("cl-email") });

    function drawLines(lines, x, align) {
      let yy = y;
      lines.forEach((l) => {
        pdf.setFont("helvetica", l.bold ? "bold" : "normal");
        pdf.setFontSize(l.size || 8);
        pdf.setTextColor(...(l.color || GRAY));
        // Long names and addresses wrap in their own half of the page.
        pdf.splitTextToSize(pdfSafe(l.text), CW / 2 - 6).forEach((part) => {
          pdf.text(part, x, yy, align ? { align } : undefined);
          yy += LH;
        });
      });
      return yy;
    }
    y = Math.max(drawLines(leftLines, ML), drawLines(rightLines, RX, "right")) + 5;

    // Meta strip
    const stripH = 15;
    pdf.setFillColor(...tint(acc, 0.92));
    pdf.roundedRect(ML, y, CW, stripH, 2, 2, "F");
    metaCols(t).forEach(([key, v, hl], i) => {
      key = key.toUpperCase();
      const x = ML + 5 + i * (CW / 4);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(5.8); pdf.setTextColor(...GRAY);
      pdf.text(key, x, y + 5.4);
      pdf.setFont("helvetica", hl ? "bold" : "normal");
      pdf.setFontSize(hl ? 10 : 8.5);
      if (hl) pdf.setTextColor(...acc); else pdf.setTextColor(...DARK);
      pdf.text(pdfSafe(String(v)), x, y + 11.2);
    });
    y += stripH + 9;
    if (cn && trimmed("cn-reason")) {
      pdf.setFontSize(8);
      const reasonLines = pdf.splitTextToSize(pdfSafe(`Reason: ${trimmed("cn-reason")}`), CW);
      pdf.setFont("helvetica", "normal"); pdf.setTextColor(...DARK);
      pdf.text(reasonLines, ML, y - 3);
      y += reasonLines.length * 4 + 2;
    }

    // Lines
    drawTableHeader();
    pdf.setLineWidth(0.2);
    items.forEach((it) => {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5);
      const descLines = pdf.splitTextToSize(pdfSafe(String(it.desc).trim() || "-"), mixed ? 88 : 100);
      ensureSpace(descLines.length * 4 + 4.5, true);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(...DARK);
      pdf.text(descLines, ML + 1, y);
      pdf.text(String(it.qty), ML + QX, y, { align: "right" });
      pdf.text(pdfSafe(money(it.price)), ML + PX, y, { align: "right" });
      if (mixed) pdf.text(vatLabel(it), ML + 150, y, { align: "right" });
      pdf.text(pdfSafe(money(lineAmount(it))), RX - 1, y, { align: "right" });
      y += descLines.length * 4 + 1.5;
      pdf.setDrawColor(...HAIR);
      pdf.line(ML, y, RX, y);
      y += 3;
    });

    // Totals
    const tRows = totalRows(t);
    ensureSpace(tRows.length * 5.5 + 6);
    const tLX = RX - 70;
    y += 2;
    tRows.forEach(([label, v, grand]) => {
      if (grand) {
        pdf.setDrawColor(...RULE); pdf.setLineWidth(0.35);
        pdf.line(tLX, y - 1.5, RX, y - 1.5);
        y += 1.5;
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(9.5); pdf.setTextColor(...DARK);
        pdf.text(pdfSafe(label), tLX, y + 2);
        pdf.setTextColor(...acc);
        pdf.text(pdfSafe(v), RX - 1, y + 2, { align: "right" });
        y += 7;
      } else {
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(...GRAY);
        pdf.text(pdfSafe(label), tLX, y + 2);
        pdf.setTextColor(...DARK);
        pdf.text(pdfSafe(v), RX - 1, y + 2, { align: "right" });
        y += 5.5;
      }
    });
    y += 6;

    // Payment details
    if (!cn && (trimmed("bank-name") || trimmed("bank-acct-num"))) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.8);
      const bankLines = [
        ...pdf.splitTextToSize(pdfSafe(`Bank: ${trimmed("bank-name")}   |   Branch code: ${trimmed("bank-branch")}`), CW - 12),
        ...pdf.splitTextToSize(pdfSafe(`Account name: ${trimmed("bank-acct-name")}   |   Account number: ${trimmed("bank-acct-num")}`), CW - 12),
      ];
      const bankH = 16 + bankLines.length * 4.5;
      ensureSpace(bankH + 4);
      pdf.setFillColor(249, 249, 248);
      pdf.roundedRect(ML, y, CW, bankH, 2, 2, "F");
      pdf.setFillColor(...acc);
      pdf.roundedRect(ML - 0.5, y + 3.5, 1.4, 6, 0.7, 0.7, "F");
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.2); pdf.setTextColor(...DARK);
      pdf.text("Payment details", ML + 6, y + 7);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.8); pdf.setTextColor(...GRAY);
      bankLines.forEach((l, i) => pdf.text(l, ML + 6, y + 13 + i * 4.5));
      pdf.setFont("helvetica", "bold"); pdf.setTextColor(...DARK);
      pdf.text(pdfSafe(`Reference: ${trimmed("bank-ref")}`), ML + 6, y + 13 + bankLines.length * 4.5);
      y += bankH + 7;
    }

    // Notes
    if (trimmed("inv-notes")) {
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5);
      const noteLines = pdf.splitTextToSize(pdfSafe(trimmed("inv-notes")), CW);
      ensureSpace(noteLines.length * 3.6 + 6);
      pdf.setDrawColor(...HAIR); pdf.setLineWidth(0.2);
      pdf.line(ML, y, RX, y);
      y += 5;
      pdf.setTextColor(...LIGHT);
      pdf.text(noteLines, ML, y);
    }

    // Footer on every page: one quiet LedgrFlow line, linked, plus page numbers
    const pages = pdf.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      pdf.setPage(i);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(6.5); pdf.setTextColor(...LIGHT);
      pdf.textWithLink(FOOTER_TEXT, ML, PH - 8, { url: FOOTER_URL });
      if (pages > 1) pdf.text(`Page ${i} of ${pages}`, RX, PH - 8, { align: "right" });
    }
    return pdf;
  }

  g("export-btn").addEventListener("click", async () => {
    const btn = g("export-btn");
    const status = g("export-status");
    if (!window.jspdf || !window.jspdf.jsPDF) {
      setStatus(status, "The PDF maker didn't load. Use Print and choose Save as PDF instead.", true);
      return;
    }
    btn.disabled = true;
    btn.textContent = "Making your PDF...";
    setStatus(status, "");
    try {
      const pdf = buildPdf(await loadLogoForPdf());
      const ok = await saveBlob(pdf.output("blob"), `${safeName(trimmed("inv-num"), "invoice")}.pdf`);
      if (ok) {
        setStatus(status, "Your PDF is downloaded.");
        const after = g("it-after");
        after.hidden = false;
      }
    } catch (e) {
      setStatus(status, "The PDF couldn't be made. Use Print and choose Save as PDF instead.", true);
    }
    btn.disabled = false;
    btn.textContent = "Download PDF";
  });

  g("print-btn").addEventListener("click", () => window.print());

  // ---------- Start ----------

  root.addEventListener("input", (e) => {
    if (e.target.closest("#items-container")) return;
    if (e.target.id === "co-vatreg") syncVatRegistration();
    if (e.target.id === "inv-date" || e.target.id === "inv-due") followDueDate();
    if (e.target.id === "doc-title" || e.target.id === "co-vatreg") followDocType();
    render();
  });
  root.addEventListener("change", (e) => {
    if (e.target.id === "co-vatreg" || e.target.id === "doc-title") {
      if (e.target.id === "co-vatreg") syncVatRegistration();
      followDocType();
      render();
    }
  });
  root.addEventListener("submit", (e) => e.preventDefault());

  const today = new Date();
  g("inv-date").value = localISO(today);
  const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);
  g("inv-due").value = localISO(due);
  followDueDate();

  syncVatRegistration();
  renderItemInputs();
  render();
})();
