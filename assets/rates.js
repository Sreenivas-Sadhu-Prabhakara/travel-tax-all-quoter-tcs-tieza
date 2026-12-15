/* ============================================================================
   THE ONE PARAMETER FILE for this tool.

   Every statutory rate, threshold, band, tier, exemption category, effective
   date and source note lives here and nowhere else. The tool ships with NONE
   of them filled in, on purpose:

     * India's TCS under section 206C(1G) of the Income-tax Act, 1961 has had
       its rate, its threshold and its effective dates changed more than once.
     * The Philippine travel tax administered by TIEZA has full, reduced and
       exempt categories whose current amounts and wording this tool does not
       claim to know.

   An authoritative-looking wrong number here becomes a wrong charge at a
   counter, so this file states the provisions by name and leaves every figure
   to the operator, who must enter it from the current circular / notification
   / TIEZA schedule and tick "confirmed" against it. Until then the tool
   stamps its output DRAFT and refuses to present an all-in price as final.

   Nothing in this file is a legal statement. Nothing here was verified.
   ========================================================================= */
(function (root) {
  "use strict";

  /* Provisions are named, never numbered beyond what is stated with
     confidence. `statuteNote` and `provisionNote` are operator fields for the
     exact instrument, limb and circular that applies to their business. */
  var PROVISIONS = {
    india: {
      key: "india",
      market: "India",
      currency: "INR",
      symbol: "₹",
      minorPerMajor: 100,              // paise
      minorName: "paise",
      taxName: "TCS (tax collected at source)",
      provision: "Income-tax Act, 1961 — section 206C(1G)",
      provisionConfidence:
        "Section 206C(1G) is the provision that puts tax collected at source on " +
        "overseas tour programme packages and on remittances under the Liberalised " +
        "Remittance Scheme. Which limb applies to your booking, and at what rate, " +
        "threshold and effective date, is for you to enter.",
      periodLabel: "financial year",
      perLabel: "per buyer (PAN), per financial year"
    },
    ph: {
      key: "ph",
      market: "Philippines",
      currency: "PHP",
      symbol: "₱",
      minorPerMajor: 100,              // centavos
      minorName: "centavos",
      taxName: "Philippine travel tax",
      provision: "Philippine travel tax, administered by TIEZA",
      provisionConfidence:
        "The travel tax is a per-passenger charge administered by the Tourism " +
        "Infrastructure and Enterprise Zone Authority (TIEZA), with full, reduced " +
        "and exempt categories. This tool ships no amounts and no category list: " +
        "the enabling instrument, the current schedule of amounts and the current " +
        "categories are for you to enter from TIEZA's own published schedule.",
      periodLabel: "per departure",
      perLabel: "per passenger, per departure"
    }
  };

  /* An empty parameter set. Every list starts empty — this tool invents no
     band, no tier and no exemption category. */
  function emptyParams() {
    return {
      schemaVersion: "travel-tax-params-v1",
      india: {
        statuteNote: "",             // operator: the exact instrument / limb
        provisionNote: "",           // operator: circular or notification reference
        /* How a threshold bites. This changes the answer enormously and this
           tool will not guess it. See quote.js taxOnCumulative().
             "excess" — the rate applies only to the part of the year's
                        cumulative consideration above the band floor.
             "whole"  — once the cumulative consideration passes a band floor,
                        that band's rate applies to the WHOLE cumulative
                        consideration, not just the excess. */
        basis: "",
        basisEffectiveFrom: "",
        basisSourceNote: "",
        basisConfirmed: false,
        bands: []                    // see makeBand()
      },
      ph: {
        statuteNote: "",
        provisionNote: "",
        tiers: [],                   // see makeTier()
        categories: []               // see makeCategory()
      }
    };
  }

  /* A threshold band. `aboveAmount` is a major-unit decimal string: the band
     applies to cumulative consideration STRICTLY ABOVE this amount. The first
     band of a table should sit above 0. */
  function makeBand(id) {
    return {
      id: id,
      aboveAmount: "",
      ratePercent: "",
      effectiveFrom: "",
      sourceNote: "",
      confirmed: false
    };
  }

  /* A per-passenger travel-tax tier (class of travel, route group — whatever
     TIEZA's current schedule actually keys on). Label is the operator's. */
  function makeTier(id) {
    return {
      id: id,
      label: "",
      amount: "",                    // major-unit decimal string, per passenger
      effectiveFrom: "",
      sourceNote: "",
      confirmed: false
    };
  }

  /* A reduced or exempt category. `kind` is one of full / reduced / exempt.
     The tool defines no categories of its own: telling a passenger they are
     exempt when they are not is the failure this emptiness prevents. */
  function makeCategory(id) {
    return {
      id: id,
      label: "",
      kind: "",                      // "" until the operator chooses
      amount: "",                    // reduced only: per-passenger amount
      effectiveFrom: "",
      sourceNote: "",
      confirmed: false
    };
  }

  var CATEGORY_KINDS = [
    { value: "full", label: "Full rate (no reduction)" },
    { value: "reduced", label: "Reduced rate (enter the reduced amount)" },
    { value: "exempt", label: "Exempt (no travel tax collected)" }
  ];

  var BASIS_OPTIONS = [
    {
      value: "excess",
      label: "Only the excess over the threshold is taxed",
      detail:
        "The rate applies to the part of the year's cumulative consideration " +
        "that sits above the band floor. A booking that straddles the floor is " +
        "split across bands."
    },
    {
      value: "whole",
      label: "The whole amount is taxed once the threshold is passed",
      detail:
        "Once cumulative consideration passes the band floor, that band's rate " +
        "applies to the whole cumulative consideration. Crossing the floor " +
        "therefore creates a cliff: the booking that crosses it carries the tax " +
        "on everything that came before it too."
    }
  ];

  var api = {
    PROVISIONS: PROVISIONS,
    CATEGORY_KINDS: CATEGORY_KINDS,
    BASIS_OPTIONS: BASIS_OPTIONS,
    emptyParams: emptyParams,
    makeBand: makeBand,
    makeTier: makeTier,
    makeCategory: makeCategory
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TravelTaxParams = api;
})(this);
