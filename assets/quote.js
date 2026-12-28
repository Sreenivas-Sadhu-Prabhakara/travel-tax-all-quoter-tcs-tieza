/* Travel-tax all-in quoter — pure logic. No DOM, no network, no floats.
   Money is BigInt minor units (paise / centavos). Rates are BigInt basis
   points (2000n = 20.00%). Dates are ISO "YYYY-MM-DD".
   Rounding: half away from zero, applied once per band / per tier line.
   Works as a browser global (window.TravelTaxQuote) and as a CommonJS module
   for `node --test`. */
(function (root) {
  "use strict";

  var P = (typeof module !== "undefined" && module.exports)
    ? require("./rates.js")
    : root.TravelTaxParams;

  var BP = 10000n; // basis points in 100%

  // ---------------------------------------------------------------- numbers

  /* Non-negative decimal string -> BigInt with `dp` decimals.
     Blank, malformed, signed or exponent input -> null. Never throws, never
     returns NaN: a bad figure must surface as null, not as a quiet zero. */
  function parseScaled(text, dp) {
    var t = String(text == null ? "" : text).trim().replace(/,/g, "").replace(/ /g, "");
    if (t === "") return null;
    var m = /^(\d*)(?:\.(\d*))?$/.exec(t);
    if (!m) return null;
    if ((m[1] || "") === "" && (m[2] || "") === "") return null;
    var frac = m[2] || "";
    var v = BigInt((m[1] || "0") + (frac + "0".repeat(dp)).slice(0, dp));
    if (frac.length > dp && frac.charCodeAt(dp) >= 53) v += 1n; // half-up on first dropped digit
    return v;
  }

  function parseMinor(text) { return parseScaled(text, 2); }   // major units -> minor units
  function parseRateBp(text) { return parseScaled(text, 2); }  // percent -> basis points

  /* Positive integer count, e.g. passengers. Blank/zero/fractional -> null. */
  function parseCount(text) {
    var t = String(text == null ? "" : text).trim();
    if (!/^\d+$/.test(t)) return null;
    var n = parseInt(t, 10);
    return n > 0 ? n : null;
  }

  /* Integer division rounded half away from zero; d must be > 0. */
  function divRound(n, d) {
    if (d <= 0n) throw new RangeError("divRound: divisor must be positive");
    if (n < 0n) return -divRound(-n, d);
    return (n * 2n + d) / (2n * d);
  }

  function applyRate(amountMinor, rateBp) { return divRound(amountMinor * rateBp, BP); }

  /* Real calendar check, not a regex alone: "2025-02-30" is not a date. */
  function isISODate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return false;
    var p = String(s).split("-");
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.getUTCFullYear() === +p[0] && d.getUTCMonth() === +p[1] - 1 && d.getUTCDate() === +p[2];
  }

  // -------------------------------------------------------------- formatting

  function groupIndian(intStr) {
    if (intStr.length <= 3) return intStr;
    var head = intStr.slice(0, -3), tail = intStr.slice(-3);
    return head.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + tail;
  }
  function groupWestern(intStr) {
    return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  /* minor units -> "₹1,23,456.78" / "₱1,620.00". No Intl, no floats, so the
     string is identical in node and in the browser. */
  function formatMoney(minor, provKey) {
    var prov = P.PROVISIONS[provKey] || P.PROVISIONS.india;
    if (typeof minor !== "bigint") return "—";
    var neg = minor < 0n, a = neg ? -minor : minor;
    var whole = (a / 100n).toString(), cents = (a % 100n).toString().padStart(2, "0");
    whole = provKey === "india" ? groupIndian(whole) : groupWestern(whole);
    return (neg ? "-" : "") + prov.symbol + whole + "." + cents;
  }

  /* basis points -> "20%" / "2.5%" / "0.75%" */
  function formatPercent(bp) {
    if (typeof bp !== "bigint") return "—";
    var neg = bp < 0n, a = neg ? -bp : bp;
    var whole = (a / 100n).toString(), frac = (a % 100n).toString().padStart(2, "0");
    frac = frac.replace(/0+$/, "");
    return (neg ? "-" : "") + whole + (frac ? "." + frac : "") + "%";
  }

  // ------------------------------------------------------- parameter hygiene

  /* A parameter counts as confirmed only when the operator ticked it AND gave
     a real effective date AND named a source. A bare tick confirms nothing. */
  function rowConfirmed(row) {
    return !!(row && row.confirmed === true &&
      isISODate(row.effectiveFrom) &&
      String(row.sourceNote || "").trim() !== "");
  }

  function rowUnconfirmedReason(row) {
    if (!row) return "missing";
    if (!isISODate(row.effectiveFrom)) return "no effective date";
    if (String(row.sourceNote || "").trim() === "") return "no source named";
    if (row.confirmed !== true) return "not ticked as checked against the current circular";
    return "";
  }

  /* Bands -> sorted, parsed bands plus hard errors. An unparseable band is an
     error, never a band silently dropped from the table. */
  function normaliseBands(bands) {
    var errors = [], out = [];
    var list = Array.isArray(bands) ? bands : [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i], n = i + 1;
      var above = parseMinor(b.aboveAmount);
      var rate = parseRateBp(b.ratePercent);
      if (above === null) { errors.push("Band " + n + ": the amount it applies above is blank or not a number."); continue; }
      if (rate === null) { errors.push("Band " + n + ": the rate is blank or not a number."); continue; }
      if (rate > BP) errors.push("Band " + n + ": the rate is over 100% — check the figure.");
      out.push({ id: b.id, row: b, index: n, aboveMinor: above, rateBp: rate });
    }
    out.sort(function (a, b) { return a.aboveMinor < b.aboveMinor ? -1 : (a.aboveMinor > b.aboveMinor ? 1 : 0); });
    for (var j = 1; j < out.length; j++) {
      if (out[j].aboveMinor === out[j - 1].aboveMinor) {
        errors.push("Two bands start above the same amount — remove one.");
        break;
      }
    }
    if (out.length && out[0].aboveMinor !== 0n) {
      errors.push("No band covers the amount from zero. Add a band that applies above 0 (its rate may be 0%).");
    }
    return { bands: out, errors: errors };
  }

  // ----------------------------------------------------- threshold mechanics

  /* THE rule of this tool, and the one that changes the answer most.

     bandAmounts(X) returns the tax that a cumulative consideration of X
     attracts, split by band. Two bases, both configurable and never assumed:

       "excess" — each band's rate applies only to the slice of X strictly
                  above its own floor and up to the next band's floor.
       "whole"  — the rate of the highest band whose floor X passes applies to
                  the WHOLE of X.

     A band applies to the amount STRICTLY ABOVE its floor: at exactly the
     floor the band below still governs. One booking's collection is always
     taxOnCumulative(after) - taxOnCumulative(before), which is what makes
     several bookings in a year aggregate correctly toward a threshold.

     Rounding happens once per band, so the per-band lines always add up to
     the total shown. */
  function bandAmounts(xMinor, bands, basis) {
    var out = new Array(bands.length);
    var i;
    for (i = 0; i < bands.length; i++) out[i] = 0n;
    if (xMinor <= 0n || !bands.length) return out;

    if (basis === "whole") {
      var top = -1;
      for (i = 0; i < bands.length; i++) if (xMinor > bands[i].aboveMinor) top = i;
      if (top >= 0) out[top] = applyRate(xMinor, bands[top].rateBp);
      return out;
    }

    for (i = 0; i < bands.length; i++) {
      var lo = bands[i].aboveMinor;
      if (xMinor <= lo) break;
      var hi = (i + 1 < bands.length) ? bands[i + 1].aboveMinor : null;
      var upper = (hi !== null && hi < xMinor) ? hi : xMinor;
      var portion = upper - lo;
      if (portion > 0n) out[i] = applyRate(portion, bands[i].rateBp);
    }
    return out;
  }

  function sum(arr) {
    var t = 0n;
    for (var i = 0; i < arr.length; i++) t += arr[i];
    return t;
  }

  function taxOnCumulative(xMinor, bands, basis) {
    return sum(bandAmounts(xMinor, bands, basis));
  }

  /* Portion of X that falls in band i under the "excess" basis — used only to
     write the derivation text. */
  function bandPortion(xMinor, bands, i) {
    var lo = bands[i].aboveMinor;
    if (xMinor <= lo) return 0n;
    var hi = (i + 1 < bands.length) ? bands[i + 1].aboveMinor : null;
    var upper = (hi !== null && hi < xMinor) ? hi : xMinor;
    var portion = upper - lo;
    return portion > 0n ? portion : 0n;
  }

  // ------------------------------------------------------------- India (TCS)

  /* Collection on THIS booking = tax due on the year's cumulative total after
     it, less the tax that was already due before it. */
  function computeIndiaTcs(args) {
    var bands = args.bands, basis = args.basis;
    var before = args.priorYtdMinor || 0n;
    var pkg = args.packageMinor || 0n;
    var after = before + pkg;

    var aBefore = bandAmounts(before, bands, basis);
    var aAfter = bandAmounts(after, bands, basis);
    var lines = [], i;

    for (i = 0; i < bands.length; i++) {
      var delta = aAfter[i] - aBefore[i];
      if (delta === 0n && aAfter[i] === 0n) continue;
      var b = bands[i];
      var derivation;
      if (basis === "whole") {
        derivation = formatPercent(b.rateBp) + " of the whole cumulative " +
          formatMoney(after, "india") + " (" + formatMoney(aAfter[i], "india") + ")" +
          (aBefore[i] > 0n ? ", less " + formatMoney(aBefore[i], "india") + " already due on " + formatMoney(before, "india") : "") +
          " — this band applies above " + formatMoney(b.aboveMinor, "india");
      } else {
        var pA = bandPortion(after, bands, i), pB = bandPortion(before, bands, i);
        derivation = formatPercent(b.rateBp) + " of " + formatMoney(pA - pB, "india") +
          " (the part of the year's total between " + formatMoney(b.aboveMinor, "india") +
          " and " + formatMoney(after, "india") + " newly taxed by this booking" +
          (pB > 0n ? "; " + formatMoney(pB, "india") + " in this band was already taxed" : "") + ")";
      }
      lines.push({
        label: "TCS band above " + formatMoney(b.aboveMinor, "india") + " at " + formatPercent(b.rateBp),
        derivation: derivation,
        amountMinor: delta,
        bandId: b.id
      });
    }

    var raw = sum(aAfter) - sum(aBefore);
    var negative = raw < 0n;
    return {
      cumulativeBeforeMinor: before,
      cumulativeAfterMinor: after,
      taxDueBeforeMinor: sum(aBefore),
      taxDueAfterMinor: sum(aAfter),
      rawMinor: raw,
      taxMinor: negative ? 0n : raw,
      negative: negative,
      lines: lines
    };
  }

  // --------------------------------------------------- Philippines (TIEZA)

  var FULL_SENTINEL = "__full__"; // "no category claimed", not an invented category

  function findById(list, id) {
    var l = Array.isArray(list) ? list : [];
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return l[i];
    return null;
  }

  /* groups: [{ count, tierId, categoryId }]. Every unresolved tier, blank
     selection or missing reduced amount is an ERROR — a group never quietly
     contributes zero tax. */
  function computePhTravelTax(args) {
    var groups = Array.isArray(args.groups) ? args.groups : [];
    var errors = [], lines = [], used = { tiers: [], categories: [] };
    var total = 0n, fullTotal = 0n;

    for (var i = 0; i < groups.length; i++) {
      var g = groups[i], n = i + 1;
      var count = parseCount(g.count);
      if (count === null) { errors.push("Passenger group " + n + ": enter a whole number of passengers, at least 1."); continue; }

      if (!g.tierId) { errors.push("Passenger group " + n + ": no travel-tax tier chosen."); continue; }
      var tier = findById(args.tiers, g.tierId);
      if (!tier) { errors.push("Passenger group " + n + ": travel-tax tier “" + g.tierId + "” is not in the parameter table."); continue; }
      var tierAmount = parseMinor(tier.amount);
      if (tierAmount === null) { errors.push("Passenger group " + n + ": tier “" + (tier.label || tier.id) + "” has no amount entered."); continue; }
      used.tiers.push(tier);

      if (!g.categoryId) { errors.push("Passenger group " + n + ": choose a category, or “Full rate — no category claimed”."); continue; }

      var perPax = tierAmount, kind = "full", catLabel = "full rate", cat = null;
      if (g.categoryId !== FULL_SENTINEL) {
        cat = findById(args.categories, g.categoryId);
        if (!cat) { errors.push("Passenger group " + n + ": category “" + g.categoryId + "” is not in the parameter table."); continue; }
        kind = cat.kind;
        catLabel = cat.label || cat.id;
        used.categories.push(cat);
        if (kind === "exempt") {
          perPax = 0n;
        } else if (kind === "reduced") {
          var red = parseMinor(cat.amount);
          if (red === null) { errors.push("Passenger group " + n + ": reduced category “" + catLabel + "” has no reduced amount entered."); continue; }
          perPax = red;
        } else if (kind === "full") {
          perPax = tierAmount;
        } else {
          errors.push("Passenger group " + n + ": category “" + catLabel + "” has no treatment set (full, reduced or exempt).");
          continue;
        }
      }

      var cn = BigInt(count);
      var amount = perPax * cn;
      var full = tierAmount * cn;
      total += amount;
      fullTotal += full;

      var how = (g.categoryId === FULL_SENTINEL || kind === "full")
        ? "full rate"
        : (kind === "exempt"
          ? "exempt — " + catLabel + ", no travel tax collected"
          : "reduced to " + formatMoney(perPax, "ph") + " per passenger — " + catLabel);

      lines.push({
        label: count + " × " + (tier.label || tier.id) + (g.categoryId === FULL_SENTINEL ? "" : " (" + catLabel + ")"),
        derivation: count + " passenger" + (count === 1 ? "" : "s") + " × " + formatMoney(perPax, "ph") +
          " (" + (tier.label || tier.id) + ", " + how + ")" +
          (full !== amount ? "; full rate would be " + formatMoney(full, "ph") : ""),
        amountMinor: amount,
        fullMinor: full,
        kind: kind,
        tierId: tier.id,
        categoryId: g.categoryId
      });
    }

    return {
      taxMinor: total,
      fullMinor: fullTotal,
      reductionMinor: fullTotal - total,
      lines: lines,
      errors: errors,
      used: used
    };
  }

  // ------------------------------------------------------------ verification

  /* A ticked India figure still does not govern a payment it was not in force
     for: dated after the payment, or dated before the 1 April 2026 switch for
     a payment on or after it (the 2025 Act changed the tour-package rate). */
  function notInForceReason(eff, onDate) {
    if (!isISODate(onDate) || !isISODate(eff)) return "";
    if (eff > onDate) return "effective only from " + eff + ", after the payment date " + onDate;
    if (eff < P.INDIA_SWITCH && onDate >= P.INDIA_SWITCH) {
      return "dated before 1 April 2026, but a payment on " + onDate +
        " falls under the Income-tax Act, 2025: check it against section 394 and date it again";
    }
    return "";
  }

  /* Structurally blocking: the tool refuses to call a price final while any
     parameter the quote leans on is unconfirmed, or not in force on onDate. */
  function verification(mode, params, used, onDate) {
    var items = [];
    if (mode === "india") {
      var ind = params.india || {};
      var basisReason = !ind.basis ? "not chosen" : (rowUnconfirmedReason({
        confirmed: ind.basisConfirmed, effectiveFrom: ind.basisEffectiveFrom, sourceNote: ind.basisSourceNote
      }) || notInForceReason(ind.basisEffectiveFrom, onDate));
      items.push({
        label: "Threshold rule (whole amount vs excess over the threshold)",
        confirmed: basisReason === "",
        reason: basisReason
      });
      /* Every band is listed, used or not: the table is one function and any
         wrong row moves where the thresholds sit. */
      (ind.bands || []).forEach(function (b, i) {
        var why = rowUnconfirmedReason(b) || notInForceReason(b.effectiveFrom, onDate);
        items.push({
          label: "Band " + (i + 1) + (b.aboveAmount ? " (above " + b.aboveAmount + ")" : "") +
            (b.ratePercent ? " at " + b.ratePercent + "%" : ""),
          confirmed: why === "",
          reason: why
        });
      });
    } else {
      /* A tier table is a lookup: only the rows this quote reads can change
         this quote's answer. */
      (used && used.tiers || []).forEach(function (t) {
        items.push({ label: "Tier “" + (t.label || t.id) + "”", confirmed: rowConfirmed(t), reason: rowUnconfirmedReason(t) });
      });
      (used && used.categories || []).forEach(function (c) {
        items.push({ label: "Category “" + (c.label || c.id) + "”", confirmed: rowConfirmed(c), reason: rowUnconfirmedReason(c) });
      });
    }
    var dedup = [], seen = {};
    items.forEach(function (it) { if (!seen[it.label]) { seen[it.label] = 1; dedup.push(it); } });
    var unconfirmed = dedup.filter(function (it) { return !it.confirmed; });
    return { items: dedup, unconfirmed: unconfirmed, allConfirmed: dedup.length > 0 && unconfirmed.length === 0 };
  }

  function paramsEntered(mode, params) {
    if (mode === "india") {
      var ind = params.india || {};
      return !!(ind.basis && (ind.bands || []).length > 0);
    }
    return ((params.ph || {}).tiers || []).length > 0;
  }

  // --------------------------------------------------------- quote assembly

  var STATUS = { NO_PRICE: "no-price", DRAFT: "draft", FINAL: "final" };
  var DRAFT_STAMP = "DRAFT — rates not verified";

  /* Saved band and threshold-rule dates that sit on the other side of the
     1 April 2026 switch from the payment. Named, never changed. */
  function actDateWarnings(ind, onDate, prov) {
    var sw = P.INDIA_SWITCH, under2025 = onDate >= sw;
    var rows = [{ label: "threshold rule", eff: ind.basisEffectiveFrom }];
    (ind.bands || []).forEach(function (b, i) { rows.push({ label: "band " + (i + 1), eff: b.effectiveFrom }); });
    var off = rows.filter(function (r) { return isISODate(r.eff) && (under2025 ? r.eff < sw : r.eff >= sw); });
    if (!off.length) return [];
    var names = off.map(function (r) { return r.label + " (effective " + r.eff + ")"; }).join(", ");
    if (under2025) {
      return ["Your saved " + names + (off.length === 1 ? " dates" : " date") + " from before 1 April 2026. A payment on " + onDate +
        " falls under " + prov.provision + ": on an overseas tour programme package that is " + prov.currentTourRule +
        " (read 22 December 2026). If this booking is a tour package, enter one band above 0 at that rate with its source and date, and tick it again. Your saved figures have not been changed."];
    }
    return ["Your saved " + names + (off.length === 1 ? " is" : " are") + " effective from 1 April 2026 or later, but a payment on " + onDate +
      " falls under " + prov.provision + " (" + prov.currentTourRule + "). Use the figures that applied on the payment date."];
  }

  function localToday() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  /* input:
       { mode, params, packageAmount, priorYtdAmount, groups,
         travellerName, bookingRef, departureDate,
         paymentDate (earlier of receipt or debit; blank = today), today }
     Returns everything the UI prints, including a derivation for every line.
     allInMinor is null whenever the tool has no business showing a price. */
  function buildQuote(input) {
    var mode = input.mode === "ph" ? "ph" : (input.mode === "india" ? "india" : "");
    var errors = [], warnings = [], lines = [];
    if (!mode) {
      return {
        mode: "", status: STATUS.NO_PRICE, draftStamp: DRAFT_STAMP, allInMinor: null,
        baseMinor: null, taxMinor: null, lines: [], errors: ["Choose a market: India (TCS) or the Philippines (travel tax)."],
        warnings: [], verification: { items: [], unconfirmed: [], allConfirmed: false },
        paramsEntered: false, formValues: {}
      };
    }

    var params = input.params || P.emptyParams();
    var today = isISODate(input.today) ? input.today : localToday();
    var payText = String(input.paymentDate || "").trim();
    if (payText && !isISODate(payText)) errors.push("The payment date is not a real date.");
    var onDate = isISODate(payText) ? payText : today;
    var prov = P.provisionFor(mode, onDate);
    var baseMinor = parseMinor(input.packageAmount);
    if (baseMinor === null && String(input.packageAmount || "").trim() !== "") {
      errors.push("Package price is not a valid amount.");
    }

    var entered = paramsEntered(mode, params);
    var taxMinor = null, detail = null, used = { tiers: [], categories: [] };

    if (mode === "india") {
      var norm = normaliseBands((params.india || {}).bands);
      errors = errors.concat(norm.errors);
      var basis = (params.india || {}).basis;
      if (entered && !basis) errors.push("The threshold rule has not been chosen.");
      var prior = parseMinor(input.priorYtdAmount);
      if (prior === null && String(input.priorYtdAmount || "").trim() !== "") {
        errors.push("Consideration already paid this year is not a valid amount.");
      }
      if (entered && !norm.errors.length && basis) {
        detail = computeIndiaTcs({
          bands: norm.bands, basis: basis,
          priorYtdMinor: prior || 0n, packageMinor: baseMinor || 0n
        });
        taxMinor = detail.taxMinor;
        lines = detail.lines;
        if (detail.negative) {
          warnings.push("Your band table makes this booking reduce the year's tax due by " +
            formatMoney(-detail.rawMinor, "india") + ". Nothing is collected and nothing is refunded here — check the bands.");
        }
        warnings = warnings.concat(actDateWarnings(params.india || {}, onDate, prov));
        if (basis === "whole" && detail.cumulativeBeforeMinor > 0n && baseMinor && detail.taxMinor > applyRate(baseMinor, norm.bands[norm.bands.length - 1].rateBp)) {
          warnings.push("This booking crosses a threshold under the whole-amount rule, so it carries tax on earlier bookings in the year too.");
        }
      }
    } else {
      var ph = params.ph || {};
      var r = computePhTravelTax({ groups: input.groups || [], tiers: ph.tiers, categories: ph.categories });
      errors = errors.concat(r.errors);
      used = r.used;
      if (entered && !r.errors.length && r.lines.length) {
        taxMinor = r.taxMinor;
        lines = r.lines;
        detail = r;
      }
    }

    var ver = verification(mode, params, used, onDate);

    var status;
    if (!entered || errors.length || taxMinor === null || baseMinor === null) status = STATUS.NO_PRICE;
    else if (!ver.allConfirmed) status = STATUS.DRAFT;
    else status = STATUS.FINAL;

    var allInMinor = (status === STATUS.NO_PRICE) ? null : baseMinor + taxMinor;

    return {
      mode: mode,
      currency: prov.currency,
      status: status,
      draftStamp: DRAFT_STAMP,
      baseMinor: baseMinor,
      taxMinor: taxMinor,
      allInMinor: allInMinor,
      lines: lines,
      detail: detail,
      errors: errors,
      warnings: warnings,
      verification: ver,
      paramsEntered: entered,
      provision: prov,
      // printed on the quote's add-on line, so a printout says which date picked the Act
      addOnBasis: prov.provision + " — " + prov.perLabel + (mode === "india"
        ? "; payment received or debited on " + onDate + (isISODate(payText) ? "" : " (none entered, so today)") : ""),
      paymentDate: onDate,
      paymentDateGiven: isISODate(payText),
      formValues: formValues(mode, input, params, detail, used, baseMinor, taxMinor, prov, onDate)
    };
  }

  /* Values handed to the exemption-paperwork sheet. PII is passed through in
     memory only — this tool never stores or transmits it. */
  function formValues(mode, input, params, detail, used, baseMinor, taxMinor, prov, onDate) {
    var v = {
      travellerName: String(input.travellerName || "").trim(),
      bookingRef: String(input.bookingRef || "").trim(),
      departureDate: String(input.departureDate || "").trim(),
      packageAmount: baseMinor === null ? "" : formatMoney(baseMinor, mode),
      claimAmount: taxMinor === null ? "" : formatMoney(taxMinor, mode),
      periodLabel: prov.periodLabel
    };
    if (mode === "india") {
      v.provision = prov.provision;
      v.paymentDate = onDate;
      var ind = params.india || {};
      var opt = (P.BASIS_OPTIONS.filter(function (o) { return o.value === ind.basis; })[0]);
      v.basisLabel = opt ? opt.label : "";
      v.categorySourceNote = String(ind.provisionNote || ind.statuteNote || "").trim();
      v.categoryEffectiveFrom = String(ind.basisEffectiveFrom || "").trim();
      v.priorYtd = formatMoney(parseMinor(input.priorYtdAmount) || 0n, "india");
      v.cumulativeAfter = detail ? formatMoney(detail.cumulativeAfterMinor, "india") : "";
    } else {
      var cat = (used.categories || [])[0] || null;
      var kinds = P.CATEGORY_KINDS.filter(function (k) { return cat && k.value === cat.kind; });
      v.categoryLabel = cat ? (cat.label || cat.id) : "Full rate — no category claimed";
      v.categoryKindLabel = kinds.length ? kinds[0].label : "Full rate (no reduction)";
      v.categorySourceNote = cat ? String(cat.sourceNote || "").trim() : "";
      v.categoryEffectiveFrom = cat ? String(cat.effectiveFrom || "").trim() : "";
      v.fullAmount = detail ? formatMoney(detail.fullMinor, "ph") : "";
      v.reductionAmount = detail ? formatMoney(detail.reductionMinor, "ph") : "";
    }
    return v;
  }

  var api = {
    BP: BP, STATUS: STATUS, DRAFT_STAMP: DRAFT_STAMP, FULL_SENTINEL: FULL_SENTINEL,
    parseScaled: parseScaled, parseMinor: parseMinor, parseRateBp: parseRateBp, parseCount: parseCount,
    divRound: divRound, applyRate: applyRate, isISODate: isISODate,
    formatMoney: formatMoney, formatPercent: formatPercent,
    rowConfirmed: rowConfirmed, rowUnconfirmedReason: rowUnconfirmedReason,
    normaliseBands: normaliseBands, bandAmounts: bandAmounts, taxOnCumulative: taxOnCumulative,
    computeIndiaTcs: computeIndiaTcs, actDateWarnings: actDateWarnings, computePhTravelTax: computePhTravelTax,
    verification: verification, paramsEntered: paramsEntered, buildQuote: buildQuote, localToday: localToday
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TravelTaxQuote = api;
})(this);
