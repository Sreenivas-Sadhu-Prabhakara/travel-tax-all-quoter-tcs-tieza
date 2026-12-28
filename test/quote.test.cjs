"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../assets/quote.js");
const P = require("../assets/rates.js");
const F = require("../assets/form-layout.js");

const R = (x) => BigInt(Math.round(x * 100)); // rupees/pesos -> minor units, test-side only

// ------------------------------------------------------------------ numbers

test("parseMinor / parseRateBp are exact and refuse junk instead of guessing", () => {
  assert.equal(Q.parseMinor("700000"), 70000000n);
  assert.equal(Q.parseMinor("1,620.50"), 162050n);
  assert.equal(Q.parseMinor("0"), 0n);
  assert.equal(Q.parseMinor("10.005"), 1001n);      // half-up on the first dropped digit
  assert.equal(Q.parseMinor("10.004"), 1000n);
  assert.equal(Q.parseMinor(""), null);             // blank is "not entered", never zero
  assert.equal(Q.parseMinor("   "), null);
  assert.equal(Q.parseMinor("-5"), null);
  assert.equal(Q.parseMinor("1e3"), null);
  assert.equal(Q.parseMinor("abc"), null);
  assert.equal(Q.parseMinor("."), null);
  assert.equal(Q.parseRateBp("20"), 2000n);
  assert.equal(Q.parseRateBp("0.5"), 50n);
  assert.equal(Q.parseRateBp("5.25"), 525n);
});

test("parseCount takes whole passengers only", () => {
  assert.equal(Q.parseCount("3"), 3);
  assert.equal(Q.parseCount("0"), null);
  assert.equal(Q.parseCount("2.5"), null);
  assert.equal(Q.parseCount(""), null);
  assert.equal(Q.parseCount("-1"), null);
});

test("divRound rounds half away from zero", () => {
  assert.equal(Q.divRound(5n, 2n), 3n);
  assert.equal(Q.divRound(4n, 2n), 2n);
  assert.equal(Q.divRound(3n, 2n), 2n);
  assert.equal(Q.divRound(1n, 2n), 1n);
  assert.equal(Q.divRound(-5n, 2n), -3n);
  assert.equal(Q.divRound(0n, 7n), 0n);
  assert.throws(() => Q.divRound(1n, 0n), RangeError);
});

test("applyRate rounds once, half away from zero", () => {
  assert.equal(Q.applyRate(70000000n, 2000n), 14000000n);  // 20% of 7,00,000.00
  assert.equal(Q.applyRate(1n, 2000n), 0n);                // 0.2 paise -> 0
  assert.equal(Q.applyRate(3n, 2000n), 1n);                // 0.6 paise -> 1
  assert.equal(Q.applyRate(25n, 2000n), 5n);
});

test("money formatting: Indian grouping for INR, three-digit for PHP", () => {
  assert.equal(Q.formatMoney(14000000n, "india"), "₹1,40,000.00");
  assert.equal(Q.formatMoney(100000000n, "india"), "₹10,00,000.00");
  assert.equal(Q.formatMoney(99n, "india"), "₹0.99");
  assert.equal(Q.formatMoney(-150n, "india"), "-₹1.50");
  assert.equal(Q.formatMoney(162000n, "ph"), "₱1,620.00");
  assert.equal(Q.formatMoney(100000000n, "ph"), "₱1,000,000.00");
  assert.equal(Q.formatMoney(undefined, "ph"), "—");
  assert.equal(Q.formatPercent(2000n), "20%");
  assert.equal(Q.formatPercent(50n), "0.5%");
  assert.equal(Q.formatPercent(525n), "5.25%");
  assert.equal(Q.formatPercent(0n), "0%");
});

test("isISODate validates the calendar, not just the shape", () => {
  assert.equal(Q.isISODate("2025-04-01"), true);
  assert.equal(Q.isISODate("2024-02-29"), true);
  assert.equal(Q.isISODate("2025-02-29"), false);
  assert.equal(Q.isISODate("2025-13-01"), false);
  assert.equal(Q.isISODate("01-04-2025"), false);
  assert.equal(Q.isISODate(""), false);
});

// --------------------------------------------------------- the band table

function bands(rows) {
  const n = Q.normaliseBands(rows);
  assert.deepEqual(n.errors, []);
  return n.bands;
}
const band = (above, rate, extra) => Object.assign(
  { id: "b" + above, aboveAmount: above, ratePercent: rate }, extra || {}
);

const THRESHOLD = bands([band("0", "0"), band("700000", "20")]);

test("normaliseBands reports bad rows loudly and never drops them silently", () => {
  let n = Q.normaliseBands([band("0", ""), band("700000", "20")]);
  assert.match(n.errors.join(" "), /rate is blank/);
  n = Q.normaliseBands([band("", "20")]);
  assert.match(n.errors.join(" "), /applies above is blank/);
  n = Q.normaliseBands([band("0", "0"), { id: "x", aboveAmount: "0", ratePercent: "5" }]);
  assert.match(n.errors.join(" "), /same amount/);
  n = Q.normaliseBands([band("700000", "20")]);
  assert.match(n.errors.join(" "), /No band covers the amount from zero/);
  n = Q.normaliseBands([band("0", "0"), band("700000", "120")]);
  assert.match(n.errors.join(" "), /over 100%/);
  assert.deepEqual(Q.normaliseBands([]).errors, []);
});

test("normaliseBands sorts bands by floor whatever order they were typed in", () => {
  const n = Q.normaliseBands([band("700000", "20"), band("0", "0"), band("1000000", "5")]);
  assert.deepEqual(n.errors, []);
  assert.deepEqual(n.bands.map((b) => b.aboveMinor), [0n, 70000000n, 100000000n]);
});

test("a band applies strictly ABOVE its floor — exact boundary and one unit either side", () => {
  // excess basis: at the floor nothing is above it yet
  assert.equal(Q.taxOnCumulative(R(699999.99), THRESHOLD, "excess"), 0n);
  assert.equal(Q.taxOnCumulative(R(700000), THRESHOLD, "excess"), 0n);
  assert.equal(Q.taxOnCumulative(70000001n, THRESHOLD, "excess"), 0n);  // 20% of 1 paisa rounds to 0
  assert.equal(Q.taxOnCumulative(R(700001), THRESHOLD, "excess"), 20n); // 20% of ₹1.00 = ₹0.20

  // whole basis: one paisa over the floor flips the ENTIRE amount into the band
  assert.equal(Q.taxOnCumulative(R(700000), THRESHOLD, "whole"), 0n);
  assert.equal(Q.taxOnCumulative(70000001n, THRESHOLD, "whole"), 14000000n);
  assert.equal(Q.taxOnCumulative(69999999n, THRESHOLD, "whole"), 0n);
});

test("the two bases give very different answers on the same table", () => {
  const x = R(1000000); // cumulative ₹10,00,000
  assert.equal(Q.taxOnCumulative(x, THRESHOLD, "excess"), R(60000));  // 20% of ₹3,00,000
  assert.equal(Q.taxOnCumulative(x, THRESHOLD, "whole"), R(200000));  // 20% of ₹10,00,000
});

test("taxOnCumulative handles zero, empty tables and multi-band ladders", () => {
  assert.equal(Q.taxOnCumulative(0n, THRESHOLD, "excess"), 0n);
  assert.equal(Q.taxOnCumulative(R(5000), [], "excess"), 0n);
  const ladder = bands([band("0", "0"), band("700000", "5"), band("2000000", "20")]);
  // ₹30,00,000: 5% of ₹13,00,000 + 20% of ₹10,00,000
  assert.equal(Q.taxOnCumulative(R(3000000), ladder, "excess"), R(65000) + R(200000));
  assert.equal(Q.taxOnCumulative(R(3000000), ladder, "whole"), R(600000)); // 20% of the whole
});

// ------------------------------------------------------------- India / TCS

test("India TCS: one booking below the threshold collects nothing", () => {
  const r = Q.computeIndiaTcs({ bands: THRESHOLD, basis: "excess", priorYtdMinor: 0n, packageMinor: R(500000) });
  assert.equal(r.taxMinor, 0n);
  assert.equal(r.negative, false);
});

test("India TCS: a booking straddling the threshold is split, and lines add up", () => {
  const r = Q.computeIndiaTcs({ bands: THRESHOLD, basis: "excess", priorYtdMinor: 0n, packageMinor: R(900000) });
  assert.equal(r.taxMinor, R(40000)); // 20% of the ₹2,00,000 above the threshold
  assert.equal(r.lines.reduce((t, l) => t + l.amountMinor, 0n), r.taxMinor);
  assert.match(r.lines[r.lines.length - 1].derivation, /20% of ₹2,00,000\.00/);
});

test("India TCS: several bookings in a year aggregate toward the threshold", () => {
  // excess basis — the year's total is what matters, not any one booking
  let collected = 0n, prior = 0n;
  for (const amt of [R(400000), R(500000), R(100000)]) {
    const r = Q.computeIndiaTcs({ bands: THRESHOLD, basis: "excess", priorYtdMinor: prior, packageMinor: amt });
    collected += r.taxMinor;
    prior += amt;
  }
  assert.equal(prior, R(1000000));
  assert.equal(collected, R(60000));                                     // 20% of ₹3,00,000
  assert.equal(collected, Q.taxOnCumulative(prior, THRESHOLD, "excess"));

  // whole basis — same bookings, far more tax, and the crossing booking carries it
  collected = 0n; prior = 0n;
  const perBooking = [];
  for (const amt of [R(400000), R(500000), R(100000)]) {
    const r = Q.computeIndiaTcs({ bands: THRESHOLD, basis: "whole", priorYtdMinor: prior, packageMinor: amt });
    perBooking.push(r.taxMinor);
    collected += r.taxMinor;
    prior += amt;
  }
  assert.deepEqual(perBooking, [0n, R(180000), R(20000)]);               // the cliff lands on booking 2
  assert.equal(collected, R(200000));                                    // 20% of ₹10,00,000
});

test("India TCS: a band table that lowers tax as the year grows is flagged, not refunded", () => {
  const falling = bands([band("0", "20"), band("700000", "5")]);
  const r = Q.computeIndiaTcs({ bands: falling, basis: "whole", priorYtdMinor: R(700000), packageMinor: R(100) });
  assert.equal(r.negative, true);
  assert.equal(r.rawMinor < 0n, true);
  assert.equal(r.taxMinor, 0n); // nothing is collected; nothing is invented as a credit
});

// ------------------------------------------------- Philippines / travel tax

const TIERS = [
  { id: "t1", label: "Economy", amount: "1620", effectiveFrom: "2025-01-01", sourceNote: "operator entry", confirmed: true },
  { id: "t2", label: "First class", amount: "2700", effectiveFrom: "2025-01-01", sourceNote: "operator entry", confirmed: true }
];
const CATS = [
  { id: "c1", label: "Operator category A", kind: "reduced", amount: "810", effectiveFrom: "2025-01-01", sourceNote: "operator entry", confirmed: true },
  { id: "c2", label: "Operator category B", kind: "exempt", amount: "", effectiveFrom: "2025-01-01", sourceNote: "operator entry", confirmed: true },
  { id: "c3", label: "Half-filled category", kind: "reduced", amount: "", effectiveFrom: "", sourceNote: "", confirmed: false },
  { id: "c4", label: "No treatment set", kind: "", amount: "", effectiveFrom: "", sourceNote: "", confirmed: false }
];
const ph = (groups) => Q.computePhTravelTax({ groups, tiers: TIERS, categories: CATS });

test("PH travel tax: full, reduced and exempt per passenger, with the derivation", () => {
  let r = ph([{ count: "3", tierId: "t1", categoryId: Q.FULL_SENTINEL }]);
  assert.deepEqual(r.errors, []);
  assert.equal(r.taxMinor, R(4860));
  assert.match(r.lines[0].derivation, /3 passengers × ₱1,620\.00/);

  r = ph([{ count: "3", tierId: "t1", categoryId: "c1" }]);
  assert.equal(r.taxMinor, R(2430));
  assert.equal(r.fullMinor, R(4860));
  assert.equal(r.reductionMinor, R(2430));
  assert.match(r.lines[0].derivation, /reduced to ₱810\.00/);

  r = ph([{ count: "2", tierId: "t2", categoryId: "c2" }]);
  assert.equal(r.taxMinor, 0n);
  assert.equal(r.fullMinor, R(5400));
  assert.match(r.lines[0].derivation, /exempt/);

  // mixed party: 2 exempt + 3 full on two tiers
  r = ph([
    { count: "2", tierId: "t1", categoryId: "c2" },
    { count: "3", tierId: "t2", categoryId: Q.FULL_SENTINEL }
  ]);
  assert.deepEqual(r.errors, []);
  assert.equal(r.taxMinor, R(8100));
  assert.equal(r.lines.reduce((t, l) => t + l.amountMinor, 0n), r.taxMinor);
});

test("PH travel tax: a lookup miss is an error, never a quiet zero", () => {
  for (const g of [
    { count: "1", tierId: "nope", categoryId: Q.FULL_SENTINEL },
    { count: "1", tierId: "", categoryId: Q.FULL_SENTINEL },
    { count: "1", tierId: "t1", categoryId: "" },
    { count: "1", tierId: "t1", categoryId: "nope" },
    { count: "1", tierId: "t1", categoryId: "c3" },   // reduced with no amount
    { count: "1", tierId: "t1", categoryId: "c4" },   // no treatment set
    { count: "0", tierId: "t1", categoryId: Q.FULL_SENTINEL },
    { count: "two", tierId: "t1", categoryId: Q.FULL_SENTINEL }
  ]) {
    const r = ph([g]);
    assert.equal(r.errors.length, 1, JSON.stringify(g) + " should error");
    assert.equal(r.lines.length, 0, JSON.stringify(g) + " should produce no line");
  }
  const r = ph([{ count: "1", tierId: "t1", categoryId: Q.FULL_SENTINEL }, { count: "1", tierId: "nope", categoryId: "c1" }]);
  assert.equal(r.errors.length, 1);
  assert.equal(r.lines.length, 1); // the good group still prices; the bad one shouts
});

// ------------------------------------------------------------ verification

test("a tick with no source and no effective date confirms nothing", () => {
  assert.equal(Q.rowConfirmed({ confirmed: true, effectiveFrom: "2025-04-01", sourceNote: "Circular X" }), true);
  assert.equal(Q.rowConfirmed({ confirmed: true, effectiveFrom: "2025-04-01", sourceNote: "  " }), false);
  assert.equal(Q.rowConfirmed({ confirmed: true, effectiveFrom: "", sourceNote: "Circular X" }), false);
  assert.equal(Q.rowConfirmed({ confirmed: false, effectiveFrom: "2025-04-01", sourceNote: "Circular X" }), false);
  assert.match(Q.rowUnconfirmedReason({ confirmed: false, effectiveFrom: "2025-04-01", sourceNote: "x" }), /not ticked/);
  assert.match(Q.rowUnconfirmedReason({ confirmed: true, effectiveFrom: "x", sourceNote: "x" }), /effective date/);
  assert.match(Q.rowUnconfirmedReason({ confirmed: true, effectiveFrom: "2025-04-01", sourceNote: "" }), /source/);
});

test("India verification lists every band, used or not, plus the threshold rule", () => {
  const p = P.emptyParams();
  p.india.basis = "excess";
  p.india.bands = [band("0", "0"), band("700000", "20")];
  const v = Q.verification("india", p, {});
  assert.equal(v.items.length, 3);
  assert.equal(v.allConfirmed, false);
  assert.equal(v.unconfirmed.length, 3);
});

test("PH verification blocks on the rows this quote actually reads", () => {
  const p = P.emptyParams();
  p.ph.tiers = TIERS;
  p.ph.categories = CATS;
  const used = Q.computePhTravelTax({ groups: [{ count: "1", tierId: "t1", categoryId: "c1" }], tiers: TIERS, categories: CATS }).used;
  const v = Q.verification("ph", p, used);
  assert.deepEqual(v.items.map((i) => i.confirmed), [true, true]);
  assert.equal(v.allConfirmed, true);

  const used2 = Q.computePhTravelTax({ groups: [{ count: "1", tierId: "t1", categoryId: "c1" }, { count: "1", tierId: "t2", categoryId: "c3" }], tiers: TIERS, categories: CATS }).used;
  assert.equal(Q.verification("ph", p, used2).allConfirmed, false);
});

// ------------------------------------------------------- the whole quote

test("with no parameters entered there is no all-in price at all", () => {
  const q = Q.buildQuote({ mode: "india", params: P.emptyParams(), packageAmount: "500000" });
  assert.equal(q.paramsEntered, false);
  assert.equal(q.status, Q.STATUS.NO_PRICE);
  assert.equal(q.allInMinor, null);
  assert.equal(q.taxMinor, null);

  const qp = Q.buildQuote({ mode: "ph", params: P.emptyParams(), packageAmount: "50000", groups: [{ count: "2", tierId: "t1", categoryId: Q.FULL_SENTINEL }] });
  assert.equal(qp.status, Q.STATUS.NO_PRICE);
  assert.equal(qp.allInMinor, null);
});

test("no market chosen is an error, not a default", () => {
  const q = Q.buildQuote({ mode: "", params: P.emptyParams() });
  assert.equal(q.status, Q.STATUS.NO_PRICE);
  assert.equal(q.allInMinor, null);
  assert.match(q.errors.join(" "), /Choose a market/);
});

test("parameters entered but unconfirmed: priced, stamped DRAFT, never final", () => {
  const p = P.emptyParams();
  p.india.basis = "excess";
  p.india.bands = [band("0", "0"), band("700000", "20")];
  const q = Q.buildQuote({ mode: "india", params: p, packageAmount: "900000", priorYtdAmount: "" });
  assert.equal(q.status, Q.STATUS.DRAFT);
  assert.equal(q.draftStamp, "DRAFT — rates not verified");
  assert.equal(q.taxMinor, R(40000));
  assert.equal(q.allInMinor, R(940000));
  assert.equal(q.verification.allConfirmed, false);
  assert.equal(q.verification.unconfirmed.length, 3);
});

test("once every figure is confirmed the quote becomes final", () => {
  const p = P.emptyParams();
  const src = { effectiveFrom: "2025-04-01", sourceNote: "operator's own reading of the current circular", confirmed: true };
  p.india.basis = "excess";
  p.india.basisEffectiveFrom = "2025-04-01";
  p.india.basisSourceNote = "operator's own reading";
  p.india.basisConfirmed = true;
  p.india.bands = [band("0", "0", src), band("700000", "20", src)];
  const q = Q.buildQuote({ mode: "india", params: p, packageAmount: "900000", priorYtdAmount: "200000", paymentDate: "2025-06-01" });
  assert.equal(q.status, Q.STATUS.FINAL);
  assert.equal(q.verification.allConfirmed, true);
  // prior ₹2,00,000 + ₹9,00,000 = ₹11,00,000 cumulative; 20% of ₹4,00,000
  assert.equal(q.taxMinor, R(80000));
  assert.equal(q.allInMinor, R(980000));
  assert.equal(q.lines.reduce((t, l) => t + l.amountMinor, 0n), q.taxMinor);
  assert.ok(q.lines.every((l) => l.derivation && l.derivation.length > 10));
});

test("a bad band table or a bad amount withdraws the price", () => {
  const p = P.emptyParams();
  p.india.basis = "excess";
  p.india.bands = [band("0", "0"), band("700000", "")];
  let q = Q.buildQuote({ mode: "india", params: p, packageAmount: "900000" });
  assert.equal(q.status, Q.STATUS.NO_PRICE);
  assert.equal(q.allInMinor, null);
  assert.ok(q.errors.length > 0);

  p.india.bands = [band("0", "0"), band("700000", "20")];
  q = Q.buildQuote({ mode: "india", params: p, packageAmount: "nine lakh" });
  assert.equal(q.status, Q.STATUS.NO_PRICE);
  assert.match(q.errors.join(" "), /not a valid amount/);
});

test("the quote carries the figures the exemption sheet prints", () => {
  const p = P.emptyParams();
  p.ph.tiers = TIERS;
  p.ph.categories = CATS;
  const q = Q.buildQuote({
    mode: "ph", params: p, packageAmount: "50000",
    groups: [{ count: "2", tierId: "t1", categoryId: "c1" }],
    travellerName: "A. Passenger", departureDate: "2026-03-01", bookingRef: "BK-1"
  });
  assert.equal(q.status, Q.STATUS.FINAL);
  assert.equal(q.taxMinor, R(1620));
  assert.equal(q.allInMinor, R(51620));
  assert.equal(q.formValues.travellerName, "A. Passenger");
  assert.equal(q.formValues.categoryLabel, "Operator category A");
  assert.equal(q.formValues.fullAmount, "₱3,240.00");
  assert.equal(q.formValues.reductionAmount, "₱1,620.00");
});

// ------------------------------------------------- the paperwork layout

test("the exemption sheet says it is this tool's own layout, not a prescribed form", () => {
  const s = F.renderSheet("ph", { travellerName: "A. Passenger" });
  assert.equal(s.prescribedFormSourced, false);
  assert.equal(s.layoutVersion, "tool-working-sheet-v2");
  assert.match(s.notice, /not a prescribed form/);
  assert.match(F.NOTICE, /Check it against the current prescribed form/);
  assert.equal(F.renderSheet("india", {}).prescribedFormSourced, false);
  assert.equal(F.renderSheet("nope", {}), null);
});

test("a figure the sheet expected but did not get prints as a gap, not a zero", () => {
  const s = F.renderSheet("ph", {});
  const claim = s.sections.find((x) => x.heading === "Claim");
  const amount = claim.fields.find((f) => /computed under this claim/.test(f.label));
  assert.equal(amount.missing, true);
  assert.match(amount.value, /not supplied/);
  const evidence = s.sections.find((x) => x.heading === "Evidence attached");
  assert.equal(evidence.fields[0].blank, true); // ruled blank for hand completion
  assert.equal(evidence.fields[0].missing, undefined);
});

// -------------------------------------------------------- shipped state

test("the tool ships with no rate, no tier and no exemption category of its own", () => {
  const p = P.emptyParams();
  assert.deepEqual(p.india.bands, []);
  assert.deepEqual(p.ph.tiers, []);
  assert.deepEqual(p.ph.categories, []);
  assert.equal(p.india.basis, "");
  assert.equal(P.makeBand("x").ratePercent, "");
  assert.equal(P.makeTier("x").amount, "");
  assert.equal(P.makeCategory("x").kind, "");
  // every selectable option carries an explicit value
  for (const o of P.CATEGORY_KINDS.concat(P.BASIS_OPTIONS)) {
    assert.ok(o.value && o.value.length > 0);
  }
});

// ------------------------------------------- the Act by payment date (1 April 2026)

test("India provision follows the payment date: 31 March 2026 is the 1961 Act, 1 April 2026 the 2025 Act", () => {
  assert.equal(P.INDIA_SWITCH, "2026-04-01");
  const old = P.provisionFor("india", "2026-03-31"), now = P.provisionFor("india", "2026-04-01");
  assert.equal(old.provision, "Income-tax Act, 1961 — section 206C(1G)");
  assert.equal(old.periodLabel, "financial year");
  assert.match(now.provision, /^Income-tax Act, 2025 — section 394/);
  assert.equal(now.periodLabel, "tax year");
  assert.match(now.source, /^https:\/\//);
  assert.equal(P.provisionFor("ph", "2026-04-01"), P.PROVISIONS.ph);

  const p = P.emptyParams();
  p.india.basis = "excess";
  p.india.bands = [band("0", "2")];
  const base = { mode: "india", params: p, packageAmount: "300000", today: "2026-12-29" };
  const qOld = Q.buildQuote(Object.assign({ paymentDate: "2026-03-31" }, base));
  const qNew = Q.buildQuote(Object.assign({ paymentDate: "2026-04-01" }, base));
  assert.match(qOld.provision.provision, /206C\(1G\)/);
  assert.match(qNew.provision.provision, /section 394/);
  assert.equal(qNew.taxMinor, R(6000)); // 2% of ₹3,00,000 from the first rupee
  assert.equal(qOld.taxMinor, qNew.taxMinor); // the date picks the citation, never the amount
  assert.equal(Q.buildQuote(base).paymentDate, "2026-12-29"); // blank = today
  assert.equal(Q.buildQuote(base).paymentDateGiven, false);
  assert.match(Q.buildQuote(Object.assign({ paymentDate: "2026-02-30" }, base)).errors.join(" "), /payment date/);

  const sheetNew = F.renderSheet("india", qNew.formValues), sheetOld = F.renderSheet("india", qOld.formValues);
  assert.match(sheetNew.subtitle, /^Income-tax Act, 2025 — section 394/);
  assert.match(sheetOld.subtitle, /^Income-tax Act, 1961 — section 206C\(1G\)/);
  assert.equal(qNew.formValues.periodLabel, "tax year");
  assert.equal(qNew.formValues.paymentDate, "2026-04-01");
});

test("saved figures dated across the switch are named, never changed", () => {
  const src = { effectiveFrom: "2025-04-01", sourceNote: "Finance Act 2025", confirmed: true };
  const p = P.emptyParams();
  Object.assign(p.india, { basis: "excess", basisEffectiveFrom: "2025-04-01", basisSourceNote: "Finance Act 2025", basisConfirmed: true });
  p.india.bands = [band("0", "5", src), band("1000000", "20", src)];
  const base = { mode: "india", params: p, packageAmount: "1500000", today: "2026-12-29" };
  const before = Q.buildQuote(Object.assign({ paymentDate: "2026-03-31" }, base));
  const after = Q.buildQuote(Object.assign({ paymentDate: "2026-04-01" }, base));
  assert.equal(before.warnings.length, 0);
  assert.equal(after.warnings.length, 1);
  assert.match(after.warnings[0], /band 1 \(effective 2025-04-01\), band 2 \(effective 2025-04-01\)/);
  assert.match(after.warnings[0], /2% of the whole package price from the first rupee, no threshold/);
  assert.match(after.warnings[0], /have not been changed/);
  // 5% of 10 lakh + 20% of 5 lakh = ₹1,50,000 either side: the warning changes no figure and no status
  assert.equal(after.taxMinor, R(150000));
  assert.equal(after.taxMinor, before.taxMinor);
  assert.equal(before.status, Q.STATUS.FINAL);
  // review: a 2025 table is not in force for a 2026-27 payment, so the price is DRAFT, not final
  assert.equal(after.status, Q.STATUS.DRAFT);
  assert.equal(after.allInMinor, before.allInMinor);
  assert.equal(after.verification.unconfirmed.length, 3);
  assert.match(after.verification.unconfirmed[1].reason, /dated before 1 April 2026.*section 394/);
  // and the other way: a 2026 figure against an earlier payment
  p.india.bands = [band("0", "2", { effectiveFrom: "2026-04-01", sourceNote: "s.394", confirmed: true })];
  p.india.basisEffectiveFrom = "2026-04-01";
  assert.match(Q.buildQuote(Object.assign({ paymentDate: "2026-03-31" }, base)).warnings.join(" "), /effective from 1 April 2026 or later.*206C\(1G\)/);
  assert.equal(Q.buildQuote(Object.assign({ paymentDate: "2026-04-01" }, base)).warnings.length, 0);
});

test("review: a figure is not final for a payment it was not in force on", () => {
  const p = P.emptyParams();
  const src = { effectiveFrom: "2026-04-01", sourceNote: "ITA 2025 s.394 serial 8", confirmed: true };
  Object.assign(p.india, { basis: "excess", basisEffectiveFrom: "2026-04-01", basisSourceNote: "s.394", basisConfirmed: true });
  p.india.bands = [band("0", "2", src)];
  const base = { mode: "india", params: p, packageAmount: "300000", today: "2026-12-29" };
  const at = (d) => Q.buildQuote(Object.assign({ paymentDate: d }, base));
  // exactly on the switch, and later: final, ₹6,000
  assert.equal(at("2026-04-01").status, Q.STATUS.FINAL);
  assert.equal(at("2026-04-01").taxMinor, R(6000));
  assert.equal(Q.buildQuote(base).status, Q.STATUS.FINAL); // blank = today
  // the day before: the 2% band was not yet in force, so not final (the figure is kept)
  const q = at("2026-03-31");
  assert.equal(q.status, Q.STATUS.DRAFT);
  assert.equal(q.taxMinor, R(6000));
  assert.match(q.verification.unconfirmed[1].reason, /effective only from 2026-04-01, after the payment date 2026-03-31/);
  // the same date logic inside the old Act: a band dated 1 Apr 2025 cannot govern a 2024 payment
  p.india.bands = [band("0", "5", { effectiveFrom: "2025-04-01", sourceNote: "Finance Act 2025", confirmed: true })];
  p.india.basisEffectiveFrom = "2025-04-01";
  assert.equal(at("2025-03-31").status, Q.STATUS.DRAFT);
  assert.equal(at("2025-04-01").status, Q.STATUS.FINAL);
});

test("review: the add-on line names the payment date that picked the Act", () => {
  const p = P.emptyParams();
  p.india.basis = "excess";
  p.india.bands = [band("0", "2")];
  const base = { mode: "india", params: p, packageAmount: "300000", today: "2026-12-29" };
  assert.equal(Q.buildQuote(Object.assign({ paymentDate: "2026-04-01" }, base)).addOnBasis,
    "Income-tax Act, 2025 — section 394 (overseas tour programme package) — per buyer (PAN), per tax year; payment received or debited on 2026-04-01");
  assert.match(Q.buildQuote(Object.assign({ paymentDate: "2026-03-31" }, base)).addOnBasis, /206C\(1G\).*financial year; payment received or debited on 2026-03-31$/);
  assert.match(Q.buildQuote(base).addOnBasis, /on 2026-12-29 \(none entered, so today\)$/);
  assert.doesNotMatch(Q.buildQuote({ mode: "ph", params: P.emptyParams(), groups: [] }).addOnBasis, /payment/);
});
