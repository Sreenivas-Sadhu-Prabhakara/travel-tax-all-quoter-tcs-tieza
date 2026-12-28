/* Travel-tax all-in quoter — DOM wiring only. All arithmetic lives in
   quote.js, all statutory parameters in rates.js, the paperwork layout in
   form-layout.js. No network calls. */
(function () {
  "use strict";

  var Q = window.TravelTaxQuote, P = window.TravelTaxParams, F = window.TravelTaxFormLayout;
  var LS_KEY = "omsme-traveltax-params-v1";
  var ENUMS = { kind: ["full", "reduced", "exempt"], basis: ["excess", "whole"] };

  function $(id) { return document.getElementById(id); }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function txt(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // ------------------------------------------------------------- storage

  /* Only the parameter tables are remembered. Traveller names, references and
     dates are never written anywhere. */
  function load() {
    var fresh = P.emptyParams();
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return fresh;
      var got = JSON.parse(raw);
      if (!got || got.schemaVersion !== fresh.schemaVersion) return fresh;
      ["statuteNote", "provisionNote", "basis", "basisEffectiveFrom", "basisSourceNote"].forEach(function (k) {
        if (typeof (got.india || {})[k] === "string") fresh.india[k] = got.india[k];
      });
      fresh.india.basisConfirmed = (got.india || {}).basisConfirmed === true;
      if (ENUMS.basis.indexOf(fresh.india.basis) < 0) fresh.india.basis = "";
      if (Array.isArray((got.india || {}).bands)) fresh.india.bands = got.india.bands;
      ["statuteNote", "provisionNote"].forEach(function (k) {
        if (typeof (got.ph || {})[k] === "string") fresh.ph[k] = got.ph[k];
      });
      if (Array.isArray((got.ph || {}).tiers)) fresh.ph.tiers = got.ph.tiers;
      if (Array.isArray((got.ph || {}).categories)) fresh.ph.categories = got.ph.categories;
      fresh.ph.categories.forEach(function (c) { if (ENUMS.kind.indexOf(c.kind) < 0) c.kind = ""; });
    } catch (e) { return P.emptyParams(); }
    return fresh;
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state.params)); } catch (e) { /* private mode: in-memory only */ }
  }

  var seq = 0;
  function nextId(p) { seq += 1; return p + "-" + Date.now().toString(36) + "-" + seq; }

  var state = { mode: "", params: load(), groups: [] };

  // --------------------------------------------------------- row builders

  function cellInput(kind, id, field, value, type, placeholder) {
    var td = document.createElement("td");
    var wrap = txt("div", "inp");
    var i = document.createElement("input");
    i.type = type || "text";
    i.value = value == null ? "" : value;
    if (placeholder) i.placeholder = placeholder;
    if (type === "text") i.autocomplete = "off";
    i.setAttribute("data-kind", kind);
    i.setAttribute("data-id", id);
    i.setAttribute("data-field", field);
    i.setAttribute("aria-label", field);
    wrap.appendChild(i);
    td.appendChild(wrap);
    return td;
  }

  function cellTick(kind, id, checked) {
    var td = txt("td", "tick");
    var i = document.createElement("input");
    i.type = "checkbox";
    i.checked = checked === true;
    i.setAttribute("data-kind", kind);
    i.setAttribute("data-id", id);
    i.setAttribute("data-field", "confirmed");
    i.setAttribute("aria-label", "checked against the current rules");
    td.appendChild(i);
    return td;
  }

  /* Every option gets an explicit value — an option element without one submits its
     own label text. Unknown values are rejected in setField, not trusted. */
  function cellSelect(kind, id, field, value, options, placeholder) {
    var td = document.createElement("td");
    var s = document.createElement("select");
    s.setAttribute("data-kind", kind);
    s.setAttribute("data-id", id);
    s.setAttribute("data-field", field);
    s.setAttribute("aria-label", field);
    var blank = document.createElement("option");
    blank.value = "";
    blank.textContent = placeholder;
    s.appendChild(blank);
    options.forEach(function (o) {
      var op = document.createElement("option");
      op.value = o.value;
      op.textContent = o.label;
      s.appendChild(op);
    });
    s.value = value || "";
    td.appendChild(s);
    return td;
  }

  function cellRemove(kind, id) {
    var td = document.createElement("td");
    var b = txt("button", "rm", "✕");
    b.type = "button";
    b.setAttribute("data-rm", kind);
    b.setAttribute("data-id", id);
    b.setAttribute("aria-label", "Remove this row");
    td.appendChild(b);
    return td;
  }

  function emptyRow(tbody, cols, message) {
    var tr = txt("tr", "empty");
    var td = txt("td", null, message);
    td.colSpan = cols;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }

  // ------------------------------------------------------------ rendering

  function renderBands() {
    var tb = $("bands-body"); clear(tb);
    var rows = state.params.india.bands;
    if (!rows.length) { emptyRow(tb, 6, "No band entered. Add one for each threshold in the provision as it stands today."); return; }
    rows.forEach(function (b) {
      var tr = document.createElement("tr");
      if (!Q.rowConfirmed(b)) tr.className = "unconfirmed";
      tr.appendChild(cellInput("band", b.id, "aboveAmount", b.aboveAmount, "text", "0"));
      tr.appendChild(cellInput("band", b.id, "ratePercent", b.ratePercent, "text", "%"));
      tr.appendChild(cellInput("band", b.id, "effectiveFrom", b.effectiveFrom, "date"));
      tr.appendChild(cellInput("band", b.id, "sourceNote", b.sourceNote, "text", "circular you read"));
      tr.appendChild(cellTick("band", b.id, b.confirmed));
      tr.appendChild(cellRemove("band", b.id));
      tb.appendChild(tr);
    });
  }

  function renderTiers() {
    var tb = $("tiers-body"); clear(tb);
    var rows = state.params.ph.tiers;
    if (!rows.length) { emptyRow(tb, 6, "No tier entered. Add one row per per-passenger amount in the current TIEZA schedule."); return; }
    rows.forEach(function (t) {
      var tr = document.createElement("tr");
      if (!Q.rowConfirmed(t)) tr.className = "unconfirmed";
      tr.appendChild(cellInput("tier", t.id, "label", t.label, "text", "as the schedule labels it"));
      tr.appendChild(cellInput("tier", t.id, "amount", t.amount, "text", "₱ per pax"));
      tr.appendChild(cellInput("tier", t.id, "effectiveFrom", t.effectiveFrom, "date"));
      tr.appendChild(cellInput("tier", t.id, "sourceNote", t.sourceNote, "text", "schedule you read"));
      tr.appendChild(cellTick("tier", t.id, t.confirmed));
      tr.appendChild(cellRemove("tier", t.id));
      tb.appendChild(tr);
    });
  }

  function renderCats() {
    var tb = $("cats-body"); clear(tb);
    var rows = state.params.ph.categories;
    if (!rows.length) { emptyRow(tb, 7, "No category entered. The tool defines none — add only categories you can point to in the current schedule."); return; }
    rows.forEach(function (c) {
      var tr = document.createElement("tr");
      if (!Q.rowConfirmed(c)) tr.className = "unconfirmed";
      tr.appendChild(cellInput("cat", c.id, "label", c.label, "text", "as the schedule names it"));
      tr.appendChild(cellSelect("cat", c.id, "kind", c.kind, P.CATEGORY_KINDS, "— choose treatment —"));
      tr.appendChild(cellInput("cat", c.id, "amount", c.amount, "text", c.kind === "reduced" ? "₱ per pax" : "reduced only"));
      tr.appendChild(cellInput("cat", c.id, "effectiveFrom", c.effectiveFrom, "date"));
      tr.appendChild(cellInput("cat", c.id, "sourceNote", c.sourceNote, "text", "schedule you read"));
      tr.appendChild(cellTick("cat", c.id, c.confirmed));
      tr.appendChild(cellRemove("cat", c.id));
      tb.appendChild(tr);
    });
  }

  function renderGroups() {
    var tb = $("groups-body"); clear(tb);
    if (!state.groups.length) { emptyRow(tb, 4, "No passengers yet."); return; }
    var tierOpts = state.params.ph.tiers.map(function (t) {
      return { value: t.id, label: (t.label || "(unlabelled tier)") + (t.amount ? " — ₱" + t.amount : " — no amount") };
    });
    var catOpts = [{ value: Q.FULL_SENTINEL, label: "Full rate — no category claimed" }].concat(
      state.params.ph.categories.map(function (c) {
        return { value: c.id, label: (c.label || "(unlabelled category)") + (c.kind ? " (" + c.kind + ")" : " (no treatment)") };
      })
    );
    state.groups.forEach(function (g) {
      var tr = document.createElement("tr");
      tr.appendChild(cellInput("group", g.id, "count", g.count, "text", "1"));
      tr.appendChild(cellSelect("group", g.id, "tierId", g.tierId, tierOpts, "— choose tier —"));
      tr.appendChild(cellSelect("group", g.id, "categoryId", g.categoryId, catOpts, "— choose category —"));
      tr.appendChild(cellRemove("group", g.id));
      tb.appendChild(tr);
    });
  }

  function renderEditors() {
    if (state.mode === "india") renderBands();
    if (state.mode === "ph") { renderTiers(); renderCats(); renderGroups(); }
  }

  // ------------------------------------------------------------- the quote

  function currentInput() {
    return {
      mode: state.mode,
      params: state.params,
      packageAmount: $("pkg").value,
      priorYtdAmount: $("prior").value,
      groups: state.groups,
      travellerName: $("traveller").value,
      bookingRef: $("bookref").value,
      departureDate: $("departure").value,
      paymentDate: $("paydate").value,
      today: Q.localToday() // taken now, so a page left open overnight does not keep yesterday
    };
  }

  function lineRow(label, derivation, amountText, cls) {
    var tr = document.createElement("tr");
    if (cls) tr.className = cls;
    var td = document.createElement("td");
    td.appendChild(txt("b", null, label));
    if (derivation) {
      var d = txt("div", "hint", derivation);
      td.appendChild(d);
    }
    tr.appendChild(td);
    var n = txt("td", "num", amountText);
    tr.appendChild(n);
    return tr;
  }

  function listBox(node, title, items) {
    clear(node);
    if (!items.length) { node.hidden = true; return; }
    node.hidden = false;
    node.appendChild(txt("b", null, title));
    var ul = document.createElement("ul");
    items.forEach(function (t) { ul.appendChild(txt("li", null, t)); });
    node.appendChild(ul);
  }

  function recompute() {
    var q = Q.buildQuote(currentInput());
    var mode = q.mode;
    if (mode) {
      var pv = q.provision;
      $("mode-hint").textContent = pv.provision + " — " + pv.perLabel + ". Amounts in " +
        pv.currency + "; the tool never converts between currencies.";
      if (mode === "india") {
        $("paydate-hint").textContent = (q.paymentDateGiven ? "" : "Blank, so today: " + q.paymentDate + ". ") +
          "This date picks the Act: " + pv.provision + ", counted per " + pv.periodLabel + ".";
      }
    }

    listBox($("errors"), "This quote has no price until these are fixed:", q.errors);
    listBox($("warnings"), "Check this before you quote:", q.warnings);

    var stamp = $("stamp");
    if (q.status === Q.STATUS.FINAL) {
      stamp.hidden = true;
    } else {
      stamp.hidden = false;
      stamp.className = "stamp" + (q.status === Q.STATUS.NO_PRICE ? " blocked" : "");
      stamp.textContent = q.status === Q.STATUS.NO_PRICE
        ? (q.paramsEntered ? "No all-in price — fix the problems listed below" : "No all-in price — no statutory figures entered")
        : q.draftStamp;
    }

    var allin = $("allin"), sub = $("allin-sub");
    if (q.allInMinor === null) {
      allin.textContent = "—";
      allin.className = "v none";
      sub.textContent = !mode ? "Choose a market to begin."
        : (!q.paramsEntered ? "Enter the statutory parameters below. This tool ships none and will not guess them."
          : (q.errors.length ? "Nothing is priced while a figure is missing or unreadable."
            : "Enter the package price to see the all-in figure."));
    } else {
      allin.textContent = Q.formatMoney(q.allInMinor, mode);
      allin.className = "v";
      var pieces = Q.formatMoney(q.baseMinor, mode) + " package + " + Q.formatMoney(q.taxMinor, mode) + " " +
        P.PROVISIONS[mode].taxName;
      sub.textContent = q.status === Q.STATUS.DRAFT
        ? "DRAFT. " + pieces + ". " + q.verification.unconfirmed.length + " figure" +
          (q.verification.unconfirmed.length === 1 ? "" : "s") + " still unconfirmed — not a final price."
        : pieces + ".";
    }

    var table = $("lines-table"), body = $("lines");
    clear(body);
    if (q.allInMinor === null && !q.lines.length) {
      table.hidden = true;
    } else {
      table.hidden = false;
      body.appendChild(lineRow("Package price", "as entered, before any statutory add-on",
        q.baseMinor === null ? "—" : Q.formatMoney(q.baseMinor, mode)));
      q.lines.forEach(function (l) {
        body.appendChild(lineRow(l.label, l.derivation, Q.formatMoney(l.amountMinor, mode)));
      });
      if (!q.lines.length && q.taxMinor !== null) {
        body.appendChild(lineRow(P.PROVISIONS[mode].taxName, "no band or tier in your table reaches this booking",
          Q.formatMoney(0n, mode)));
      }
      body.appendChild(lineRow("Statutory add-on", q.provision.provision + " — " + q.provision.perLabel,
        q.taxMinor === null ? "—" : Q.formatMoney(q.taxMinor, mode), "sub"));
      body.appendChild(lineRow("All-in price",
        q.status === Q.STATUS.FINAL ? "package + statutory add-on" : "not a final price — see the stamp above",
        q.allInMinor === null ? "—" : Q.formatMoney(q.allInMinor, mode), "total"));
    }

    var verify = $("verify"), vl = $("verify-list");
    clear(vl);
    if (!q.verification.items.length) {
      verify.hidden = true;
    } else {
      verify.hidden = false;
      q.verification.items.forEach(function (it) {
        var li = txt("li", it.confirmed ? "yes" : "no", it.label);
        if (!it.confirmed && it.reason) li.appendChild(txt("span", "why", " — " + it.reason));
        vl.appendChild(li);
      });
    }

    var badge = $("params-badge");
    badge.textContent = q.verification.allConfirmed ? "confirmed by you" : "unverified";
    badge.className = "unver" + (q.verification.allConfirmed ? " ok" : "");

    paintSheet(q);
  }

  function paintSheet(q) {
    var sheet = $("sheet");
    if (!q.mode) { sheet.hidden = true; return; }
    var s = F.renderSheet(q.mode, q.formValues);
    if (!s) { sheet.hidden = true; return; }
    sheet.hidden = false;
    $("sheet-title").textContent = s.title;
    $("sheet-sub").textContent = s.subtitle;
    var notice = $("sheet-notice");
    clear(notice);
    notice.appendChild(txt("b", null, "Layout warning (" + s.layoutVersion + ")"));
    notice.appendChild(txt("div", null, s.notice));
    if (q.status !== Q.STATUS.FINAL) {
      notice.appendChild(txt("div", null, q.draftStamp + " — the figures on this sheet come from parameters you have not yet confirmed."));
    }
    var body = $("sheet-body");
    clear(body);
    s.sections.forEach(function (sec) {
      body.appendChild(txt("h3", null, sec.heading));
      sec.fields.forEach(function (f) {
        var row = txt("div", "f");
        row.appendChild(txt("span", "l", f.label + (f.hint ? " (" + f.hint + ")" : "")));
        var cls = "val" + (f.missing ? " missing" : (f.blank ? " blank" : ""));
        row.appendChild(txt("span", cls, f.blank ? "…………………………" : f.value));
        body.appendChild(row);
      });
    });
  }

  // ---------------------------------------------------------------- wiring

  function findRow(kind, id) {
    var p = state.params;
    if (kind === "band") return p.india.bands.filter(function (r) { return r.id === id; })[0];
    if (kind === "tier") return p.ph.tiers.filter(function (r) { return r.id === id; })[0];
    if (kind === "cat") return p.ph.categories.filter(function (r) { return r.id === id; })[0];
    if (kind === "group") return state.groups.filter(function (r) { return r.id === id; })[0];
    return null;
  }

  /* Never trust a submitted select value: an enum field only accepts a value
     from its own list, anything else becomes blank and is reported as an
     error by the pure logic rather than silently applied. */
  function setField(row, field, value) {
    if (ENUMS[field] && value !== "" && ENUMS[field].indexOf(value) < 0) value = "";
    row[field] = value;
  }

  function onRowEdit(ev) {
    var t = ev.target;
    var kind = t.getAttribute && t.getAttribute("data-kind");
    if (!kind) return;
    var row = findRow(kind, t.getAttribute("data-id"));
    if (!row) return;
    var field = t.getAttribute("data-field");
    if (field === "confirmed") row.confirmed = t.checked === true;
    else setField(row, field, t.value);
    if (kind !== "group") save();
    if (kind === "cat" && field === "kind") { renderCats(); renderGroups(); }
    if (kind === "tier" && (field === "label" || field === "amount")) renderGroups();
    if (kind === "cat" && field === "label") renderGroups();
    recompute();
  }

  function onRowRemove(ev) {
    var b = ev.target.closest ? ev.target.closest("[data-rm]") : null;
    if (!b) return;
    var kind = b.getAttribute("data-rm"), id = b.getAttribute("data-id");
    var drop = function (list) { return list.filter(function (r) { return r.id !== id; }); };
    if (kind === "band") { state.params.india.bands = drop(state.params.india.bands); renderBands(); }
    if (kind === "tier") {
      state.params.ph.tiers = drop(state.params.ph.tiers);
      state.groups.forEach(function (g) { if (g.tierId === id) g.tierId = ""; });
      renderTiers(); renderGroups();
    }
    if (kind === "cat") {
      state.params.ph.categories = drop(state.params.ph.categories);
      state.groups.forEach(function (g) { if (g.categoryId === id) g.categoryId = ""; });
      renderCats(); renderGroups();
    }
    if (kind === "group") { state.groups = drop(state.groups); renderGroups(); }
    if (kind !== "group") save();
    recompute();
  }

  function setMode(m) {
    if (m !== "india" && m !== "ph") return;
    state.mode = m;
    var prov = P.PROVISIONS[m];
    Array.prototype.forEach.call(document.querySelectorAll("[data-mode]"), function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-mode") === m ? "true" : "false");
    });
    Array.prototype.forEach.call(document.querySelectorAll(".cursym"), function (s) { s.textContent = prov.symbol; });
    $("work").hidden = false;
    $("pkg-unit").textContent = "in " + prov.currency + ", held as " + prov.minorName;
    $("prior-wrap").hidden = (m !== "india");
    $("paydate-wrap").hidden = (m !== "india");
    $("groups-card").hidden = (m !== "ph");
    $("params-india").hidden = (m !== "india");
    $("params-ph").hidden = (m !== "ph");
    $("params-step").textContent = (m === "ph") ? "4" : "3";
    $("params-intro").textContent = prov.provisionConfidence;
    if (m === "ph" && !state.groups.length) addGroup();
    renderEditors();
    recompute();
  }

  function addGroup() {
    state.groups.push({ id: nextId("g"), count: "1", tierId: "", categoryId: Q.FULL_SENTINEL });
  }

  function printAs(what) {
    document.body.setAttribute("data-print", what);
    window.print();
    window.setTimeout(function () { document.body.removeAttribute("data-print"); }, 0);
  }

  function init() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-mode]"), function (b) {
      b.addEventListener("click", function () { setMode(b.getAttribute("data-mode")); });
    });

    ["pkg", "prior", "paydate", "traveller", "bookref", "departure"].forEach(function (id) {
      $(id).addEventListener("input", recompute);
      $(id).addEventListener("change", recompute);
    });

    ["params-card", "groups-card"].forEach(function (id) {
      $(id).addEventListener("input", onRowEdit);
      $(id).addEventListener("change", onRowEdit);
      $(id).addEventListener("click", onRowRemove);
    });

    var basis = $("basis");
    basis.value = state.params.india.basis || "";
    $("basis-eff").value = state.params.india.basisEffectiveFrom || "";
    $("basis-src").value = state.params.india.basisSourceNote || "";
    $("basis-conf").checked = state.params.india.basisConfirmed === true;
    $("in-statute").value = state.params.india.statuteNote || "";
    $("in-note").value = state.params.india.provisionNote || "";
    $("ph-statute").value = state.params.ph.statuteNote || "";
    $("ph-note").value = state.params.ph.provisionNote || "";

    function basisDetail() {
      var o = P.BASIS_OPTIONS.filter(function (x) { return x.value === basis.value; })[0];
      $("basis-detail").textContent = o ? o.detail
        : "This tool does not assume which rule applies. Read the provision as it stands and choose.";
    }
    basisDetail();

    basis.addEventListener("change", function () {
      setField(state.params.india, "basis", basis.value);
      basis.value = state.params.india.basis;  // reflect a rejected value back to the UI
      basisDetail(); save(); recompute();
    });
    [["basis-eff", "basisEffectiveFrom"], ["basis-src", "basisSourceNote"],
     ["in-statute", "statuteNote"], ["in-note", "provisionNote"]].forEach(function (pair) {
      $(pair[0]).addEventListener("input", function () { state.params.india[pair[1]] = $(pair[0]).value; save(); recompute(); });
    });
    $("basis-conf").addEventListener("change", function () {
      state.params.india.basisConfirmed = $("basis-conf").checked === true; save(); recompute();
    });
    [["ph-statute", "statuteNote"], ["ph-note", "provisionNote"]].forEach(function (pair) {
      $(pair[0]).addEventListener("input", function () { state.params.ph[pair[1]] = $(pair[0]).value; save(); recompute(); });
    });

    $("add-band").addEventListener("click", function () {
      state.params.india.bands.push(P.makeBand(nextId("b"))); save(); renderBands(); recompute();
    });
    $("add-tier").addEventListener("click", function () {
      state.params.ph.tiers.push(P.makeTier(nextId("t"))); save(); renderTiers(); renderGroups(); recompute();
    });
    $("add-cat").addEventListener("click", function () {
      state.params.ph.categories.push(P.makeCategory(nextId("c"))); save(); renderCats(); renderGroups(); recompute();
    });
    $("add-group").addEventListener("click", function () { addGroup(); renderGroups(); recompute(); });

    $("reset-params").addEventListener("click", function () {
      if (!window.confirm("Clear every rate, threshold, tier and category you have entered?")) return;
      state.params = P.emptyParams();
      state.groups = [];
      try { localStorage.removeItem(LS_KEY); } catch (e) { /* nothing stored */ }
      basis.value = ""; $("basis-eff").value = ""; $("basis-src").value = ""; $("basis-conf").checked = false;
      $("in-statute").value = ""; $("in-note").value = ""; $("ph-statute").value = ""; $("ph-note").value = "";
      basisDetail();
      if (state.mode === "ph") addGroup();
      renderEditors(); recompute();
    });

    $("print-quote").addEventListener("click", function () { printAs("quote"); });
    $("print-sheet").addEventListener("click", function () { printAs("sheet"); });

    recompute();
  }

  init();
})();
