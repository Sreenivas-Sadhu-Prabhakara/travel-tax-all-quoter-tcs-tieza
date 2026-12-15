# Travel-tax all-in quoter (TCS / TIEZA)

A single-page calculator that puts the **statutory add-on** on a travel booking — India's
tax collected at source under **section 206C(1G)**, or the **Philippine travel tax
administered by TIEZA** — and prints a transparent all-in price where every line shows
where it came from, plus a working sheet for the exemption paperwork.

Part of the **Open MSME** family of free tools for micro and small businesses in India
and the Philippines.

## This tool ships with no rates in it

That is the point, and it is not an oversight.

The rate, the threshold and the effective date under section 206C(1G) have each changed
more than once, and the Philippine travel tax has full, reduced and exempt categories
whose current amounts and wording this tool does not claim to know. A plausible-looking
wrong figure here becomes a wrong charge at a counter, so the tool names the provisions
and asks the operator for every figure, from the circular or schedule in front of them.

**Every rate, threshold, band, tier, exemption category, effective date and source note
lives in one file — `assets/rates.js` — and ships empty.** The tool defines no exemption
category and no reduced rate of its own: telling a passenger they are exempt when they
are not is the failure that emptiness prevents.

Until each figure has an effective date, a named source and the operator's tick, the quote
is stamped **DRAFT — rates not verified** and the all-in price is not presented as final.
The tick records the *operator's* check. This tool verifies nothing.

## What it does

* **India mode.** A table of rate bands plus an explicit **threshold rule**, and the
  consideration a buyer has already paid this financial year. The tool collects the
  difference between the tax due on the year's cumulative total after this booking and the
  tax that was already due before it — which is what makes several bookings in a year
  aggregate correctly toward a threshold.
* **Philippines mode.** Per-passenger tiers and operator-defined reduced/exempt categories,
  priced per passenger group, with the full rate that would otherwise apply shown alongside.
* **Every line shows its derivation** — the rate, the slice of the amount it was applied to
  and why — so an operator can explain the figure at the counter.
* **A failure never reads as a success.** A blank or unreadable amount, an unknown tier, a
  category with no treatment set, or a reduced category with no amount is reported as an
  error and the all-in price is withdrawn. It never quietly contributes zero.
* **An exemption / reduced-rate working sheet** that prints with the quote's figures.

## Who it's for

Outbound and inbound tour operators and travel agents who quote packages across India and
the Philippines and need the statutory add-on to be defensible rather than remembered.

## The named rules it implements

| Rule | How this tool handles it |
|---|---|
| **Income-tax Act, 1961 — section 206C(1G)** (tax collected at source on overseas tour programme packages and on remittances under the Liberalised Remittance Scheme) | Named, never quantified. The rate, the threshold(s), the number of bands, the effective date and which limb applies are operator-entered parameters in `assets/rates.js`. Applied per buyer, per financial year, on the cumulative consideration. |
| **The threshold rule** (whole amount vs excess over the threshold) | Not assumed. An explicit operator choice with its own effective date, source note and tick. The two give very different answers and the tool says so. |
| **Philippine travel tax, administered by TIEZA** | Named, never quantified. Per-passenger tiers and the reduced/exempt categories are operator-defined rows, each with its own effective date, source note and tick. |
| **Exemption / reduced-rate paperwork** | Printed on **this tool's own working layout** (`assets/form-layout.js`, version `tool-working-sheet-v1`) — see below. |

Nothing above makes anybody compliant, certified or exempt. The tool computes what the
operator tells it the rules are, and shows its working.

## The exemption paperwork is this tool's own layout

The sheet the tool prints is **not** a reproduction of any prescribed form. The prescribed
layouts for a TIEZA reduced-rate or exemption application, and for a buyer's declaration to
a tour operator under section 206C(1G), were not sourced, so no heading, field order or
field name on the sheet is claimed to match a published form. The sheet says this on its
own face, and the layout lives in exactly one file (`assets/form-layout.js`). **Check it
against the current prescribed form before filing or relying on it.**

## Install and run

A static page — no build step, no dependencies, no network calls. Serve the folder:

```sh
python3 -m http.server 20312
```

Then visit <http://localhost:20312/>. You can also open `index.html` directly.

Tests (Node 18+, no dependencies):

```sh
node --test
```

The tests cover the money arithmetic and rounding, both threshold bases, the exact
threshold boundary and one minor unit either side, several bookings aggregating across a
financial year, the lookup misses that must surface as errors, and the blocking rule that
keeps an unconfirmed quote from reading as final.

## Scope and accuracy

* **This is not tax advice, and nothing in it has been verified.** Every rate, threshold,
  tier, category and effective date was entered by the operator, not by the author.
* **The tool knows nothing about a buyer's earlier bookings.** The consideration already
  paid in the financial year is typed in from the operator's own books.
* It does **not** file anything, generate a statutory return, produce a challan, or track
  what has been deposited. It quotes a price and prints a working sheet.
* It does **not** convert between currencies. India mode is in rupees (paise), Philippines
  mode in pesos (centavos), and the two never meet.
* Money is integer minor units held as `BigInt`, never a binary float. Rounding is **half
  away from zero**, applied once per band and once per passenger line, so the printed lines
  always add up to the printed total.
* **Nothing leaves the browser.** There are no network calls. The parameter tables are
  saved in the browser's own local storage so they need not be retyped; traveller names,
  booking references and departure dates are held in the page only while the tab is open
  and are never saved or exported. Anyone with access to that browser profile on that
  machine can read the saved parameters; nobody else can.

MIT licensed.
