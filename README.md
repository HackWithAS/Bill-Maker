# PS Construction — legacy browser Bill Maker

This is the standalone legacy HTML invoice template, not the newer PSC Biller
Android project or the Hisaab payroll system. Open index.html in a browser to make
a labour/work or material/supply bill. No login or cloud storage is required;
print/save PDF before closing the tab if you want to keep the bill. The page requests an external font when online; the browser can still use its fallback font offline. There is no cloud invoice storage.

## Quick example (fictional data)

Open [index.html](index.html), select Labour/Work or Material/Supply, enter the invoice number, date and a fictional client, then complete a line. For example, a material line with quantity 2 and rate ₹10 should preview ₹20. Choose **Preview Bill** to review the details, or **Print / Save PDF** to use the browser's print dialog. For labour examples, select the unit before entering the dimensions. Use the expected contract formula and verify the displayed amounts before printing.

## Measurement and amounts

The existing labour measurement formulas are preserved:

- Sq ft: number × length × height × 10.76
- Running ft: number × length × 3.28
- Cubic ft: number × length × width × depth (unchanged direct formula)

Changing the measurement type retains previously entered height/width and depth
in that draft row. Hidden dimensions never contribute to the active formula;
clearing a visible dimension or deleting the row removes its saved value.

Material amount is quantity × rate. Verify that these templates and units match
the contract and measurements being invoiced; this app is not tax/accounting
advice. Rates and quantities are multiplied as decimal values, rounded to paise
per line, and summed as integer paise. Whole-rupee amounts retain the original
short display; fractional amounts now show the paise rather than hiding them.

Invoice number, date and customer are required. Completely blank placeholder
rows are ignored; partial, invalid, non-finite, negative-rate or nonpositive
quantity/dimension rows prevent preview/print. A zero rate is allowed on a
complete line, but a bill must have a positive total. User-entered text is
escaped in both bill preview and print. No real billing data is included in tests.

## Offline regression tests

The dependency-free [Node check](tests/labour-dimensions.cjs) runs the real invoice script with a synthetic DOM and print-popup adapter:

```sh
node tests/labour-dimensions.cjs
```

It checks the preserved eight-column invoice, square/running/cubic-foot and high-precision dimension values, calculation output, repeated measurement-mode switches and generated preview/print markup. It does not create a physical PDF.

The separate [browser check](tests/invoice_browser.py) uses a locally installed Chromium, Python Playwright and
PyMuPDF. Example:

```sh
python -m pip install playwright pymupdf
CHROME=/path/to/chromium python tests/invoice_browser.py
```

The check uses fictional customer information, blocks external network requests
and suppresses the OS print dialog, but renders the actual generated print popup
to A4 PDFs. It verifies markup stays text, validation, exact amounts, a
three-item labour bill, an eight-item material bill with signatory on page one,
and a 390px mobile preview. The 42-item material test also verifies multiple
A4 pages: every item is printed exactly once and in order, continuation
headings are repeated, and the total, notes and signatory appear once after
the final line. Longer invoices may flow onto additional A4 pages; no one-page
guarantee is made for arbitrary item counts.
