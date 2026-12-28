/* ============================================================================
   THE ONE FILE that defines the exemption / reduced-rate paperwork layout.

   READ THIS BEFORE YOU FILE ANYTHING.

   This layout is THIS TOOL'S OWN WORKING LAYOUT. It is not a reproduction of
   any prescribed form, and no field order, field name, box number or heading
   below should be taken as matching a published form. The tool could not
   source the prescribed layouts for:

     * a TIEZA reduced-rate or exemption certificate application, or
     * the declaration an Indian buyer gives a tour operator in support of a
       lower or nil collection of TCS (section 206C(1G) of the 1961 Act, or
       section 394 of the Income-tax Act, 2025 from 1 April 2026).

   So it prints a plain working sheet that captures what an operator needs on
   file, and says so on the sheet itself. Check it against the current
   prescribed form before use, and retype onto that form if one exists.

   If you later source the prescribed layout, change it HERE and nowhere else.
   ========================================================================= */
(function (root) {
  "use strict";

  var LAYOUT_VERSION = "tool-working-sheet-v2"; // v2: India provision and year by payment date

  var NOTICE =
    "This sheet is this tool's own working layout, not a prescribed form. No " +
    "field order or heading here is claimed to match any published form. Check " +
    "it against the current prescribed form before filing or relying on it.";

  /* Sections are rendered in order. A field with `from` is filled from the
     quote; a field without one prints as a ruled blank for hand completion. */
  var SHEETS = {
    ph: {
      key: "ph",
      title: "Travel-tax reduced-rate / exemption claim — working sheet",
      subtitle:
        "Philippine travel tax, administered by TIEZA. Supporting record kept " +
        "by the tour operator or travel agent.",
      sections: [
        {
          heading: "Passenger",
          fields: [
            { label: "Passenger name (as in travel document)", from: "travellerName" },
            { label: "Travel document number", hint: "written on the operator's copy only" },
            { label: "Date of departure", from: "departureDate" },
            { label: "Route / flight", hint: "" }
          ]
        },
        {
          heading: "Claim",
          fields: [
            { label: "Category claimed", from: "categoryLabel" },
            { label: "Treatment", from: "categoryKindLabel" },
            { label: "Operator's source for this category", from: "categorySourceNote" },
            { label: "Stated effective from", from: "categoryEffectiveFrom" },
            { label: "Travel tax that would otherwise apply", from: "fullAmount" },
            { label: "Travel tax computed under this claim", from: "claimAmount" },
            { label: "Reduction claimed", from: "reductionAmount" }
          ]
        },
        {
          heading: "Evidence attached",
          fields: [
            { label: "Document 1", hint: "describe and attach" },
            { label: "Document 2", hint: "describe and attach" },
            { label: "Document 3", hint: "describe and attach" }
          ]
        },
        {
          heading: "Declarations",
          fields: [
            { label: "Passenger signature / date", hint: "" },
            { label: "Operator staff name / signature / date", hint: "" }
          ]
        }
      ]
    },
    india: {
      key: "india",
      title: "Buyer declaration for tax collected at source — working sheet",
      subtitle:
        "{provision}. Supporting record kept by the tour operator. Not a " +
        "substitute for any prescribed declaration.",
      sections: [
        {
          heading: "Buyer",
          fields: [
            { label: "Buyer name", from: "travellerName" },
            { label: "PAN", hint: "written on the operator's copy only" },
            { label: "Booking reference", from: "bookingRef" },
            { label: "Date of departure", from: "departureDate" },
            { label: "Payment received or debited on (the earlier)", from: "paymentDate" }
          ]
        },
        {
          heading: "Aggregation in the year",
          fields: [
            { label: "Year counted", from: "periodLabel" },
            { label: "Consideration already paid by this buyer in the year", from: "priorYtd" },
            { label: "This booking", from: "packageAmount" },
            { label: "Cumulative after this booking", from: "cumulativeAfter" },
            { label: "Threshold rule applied", from: "basisLabel" }
          ]
        },
        {
          heading: "Collection",
          fields: [
            { label: "Tax collected on this booking", from: "claimAmount" },
            { label: "Operator's source for the rate and threshold", from: "categorySourceNote" },
            { label: "Stated effective from", from: "categoryEffectiveFrom" }
          ]
        },
        {
          heading: "Declarations",
          fields: [
            { label: "Buyer signature / date", hint: "" },
            { label: "Operator staff name / signature / date", hint: "" }
          ]
        }
      ]
    }
  };

  /* Resolve a sheet against a plain object of quote values. Unknown keys are
     NOT silently blanked: a field whose `from` is missing from the values
     renders as an explicit gap so a missing figure cannot read as a zero. */
  function renderSheet(mode, values) {
    var sheet = SHEETS[mode];
    if (!sheet) return null;
    var v = values || {};
    return {
      layoutVersion: LAYOUT_VERSION,
      prescribedFormSourced: false,
      notice: NOTICE,
      title: sheet.title,
      // {provision} is filled from the quote, so the sheet names the Act for the payment date
      subtitle: sheet.subtitle.replace("{provision}", v.provision || "— provision not supplied —"),
      sections: sheet.sections.map(function (s) {
        return {
          heading: s.heading,
          fields: s.fields.map(function (f) {
            var out = { label: f.label, hint: f.hint || "", blank: true, value: "" };
            if (f.from) {
              if (Object.prototype.hasOwnProperty.call(v, f.from) && v[f.from] !== "" && v[f.from] != null) {
                out.value = String(v[f.from]);
                out.blank = false;
              } else {
                out.value = "— not supplied —";
                out.blank = false;
                out.missing = true;
              }
            }
            return out;
          })
        };
      })
    };
  }

  var api = {
    LAYOUT_VERSION: LAYOUT_VERSION,
    NOTICE: NOTICE,
    SHEETS: SHEETS,
    renderSheet: renderSheet
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TravelTaxFormLayout = api;
})(this);
