"""Offline browser tests with fictional invoices, never real customer records."""
import os
from pathlib import Path
import tempfile

import fitz
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
# Synthetic punctuation/markup must render as literal text.
PROBE = '<b data-probe="literal">not markup</b> & "quoted"'


def fill_header(page, prefix):
    values = {
        "invoice": "TEST-1",
        "date": "2026-12-25",
        "client": 'Fictional <Customer> & Co.',
        "address": PROBE,
        "subject": "Synthetic bill",
        "notes": 'Notes line 1\nNotes line 2 & <example>',
    }
    if prefix == "l":
        values["ra"] = 'RA <test> & "2"'
    for field, value in values.items():
        page.locator(f"#{prefix}-{field}").fill(value)


def fill_labour(page, rowid, desc, nos, length, typ, rate, height=None, depth=None):
    page.locator("#ldesc-"+rowid).fill(desc)
    page.locator("#lnos-"+rowid).fill(str(nos))
    page.locator("#llen-"+rowid).fill(str(length))
    page.locator("#ltype-"+rowid).select_option(typ)
    if height is not None:
        page.locator("#lht-"+rowid).fill(str(height))
    if depth is not None:
        page.locator("#ldepth-"+rowid).fill(str(depth))
    page.locator("#lrate-"+rowid).fill(str(rate))


def fill_material(page, rowid, desc, qty, unit, rate):
    page.locator("#mdesc-"+rowid).fill(desc)
    page.locator("#mqty-"+rowid).fill(str(qty))
    page.locator("#munit-"+rowid).select_option(unit)
    page.locator("#mrate-"+rowid).fill(str(rate))


def synthetic_page(browser, width=1280):
    context = browser.new_context(viewport={"width": width, "height": 900})
    context.route("https://**", lambda route: route.abort())
    context.route("http://**", lambda route: route.abort())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto((ROOT / "index.html").as_uri())
    # Leave the actual print window/HTML intact; suppress only OS print dialog.
    page.evaluate("""() => {
      const open = window.open;
      window.open = (...args) => {
        const child = open.apply(window, args);
        if (child) child.print = () => {};
        return child;
      };
    }""")
    return context, page, errors


def check_pdf(popup, expected_amount):
    popup.locator(".bill-sign-name").wait_for()
    assert popup.locator("[data-probe]").count() == 0
    assert PROBE in popup.locator(".bill-paper").inner_text()
    assert popup.locator(".bill-total-row").inner_text().endswith(expected_amount)
    with tempfile.TemporaryDirectory() as tmp:
        pdf = Path(tmp) / "synthetic.pdf"
        popup.pdf(path=str(pdf), format="A4", print_background=True, prefer_css_page_size=True)
        with fitz.open(pdf) as document:
            assert len(document) == 1, f"expected single A4 page, got {len(document)}"
            first = document[0]
            assert abs(first.rect.width - 595.28) < 2
            assert abs(first.rect.height - 841.89) < 2
            text = " ".join(first.get_text().split())
            assert "Authorized Signatory & Stamp" in text, text[-500:]
            assert "Fictional <Customer> & Co." in text
            assert expected_amount.lstrip("₹") in text
    popup.close()


with sync_playwright() as pw:
    chrome = os.environ.get("CHROME")
    if not chrome:
        raise SystemExit("Set CHROME to a locally installed Chromium browser.")
    browser = pw.chromium.launch(executable_path=chrome, args=["--no-sandbox"])

    ctx, page, errors = synthetic_page(browser)
    preview = page.locator('#form-labour button[onclick="previewBill(\'labour\')"]')
    preview.click()
    assert "invoice number" in page.locator("#l-bill-error").inner_text()
    assert page.locator("#modal").is_hidden()
    fill_header(page,"l")
    page.locator("#ldesc-L1").fill("Incomplete")
    preview.click()
    assert "Row 1" in page.locator("#l-bill-error").inner_text()
    fill_labour(page,"L1",PROBE,2,3,"sqft",10.50,height=1)
    fill_labour(page,"L2","Running test",2,2,"rft",1.25)
    fill_labour(page,"L3","Volume test",1,2,"cft",5.25,height=2,depth=0.5)
    # Original constants; 64.56*10.50 + 13.12*1.25 + 2*5.25 = 704.78.
    expected = "₹704.78"
    assert page.locator("#l-total-display").inner_text() == expected
    assert page.locator("#l-item-count").inner_text() == "3"
    page.locator("#lrate-L1").fill("-2")
    preview.click()
    assert "non-negative rate" in page.locator("#l-bill-error").inner_text()
    page.locator("#lrate-L1").fill("10.50")
    preview.click()
    assert page.locator("#l-bill-error").is_hidden()
    assert page.locator("#modal").is_visible()
    assert page.locator("#modal [data-probe]").count() == 0
    assert PROBE in page.locator("#modal .bill-paper").inner_text()
    assert page.locator("#modal tbody tr").count() == 3
    assert page.locator("#modal .bill-total-row").inner_text().endswith(expected)
    with page.expect_popup() as launched:
        page.locator("#modal-body button[onclick='doPrint()']").click()
    check_pdf(launched.value, expected)
    page.locator("#modal-body button[onclick='closeModal()']").click()
    assert not errors, errors
    ctx.close()

    ctx, page, errors = synthetic_page(browser)
    page.locator("#tab-material").click()
    fill_header(page,"m")
    # Eight material rows must leave the signature on page one.
    for _ in range(5):
        page.locator('#form-material button[onclick="addMaterialRow()"]').first.click()
    fill_material(page,"M1",PROBE,1,"pcs",10.075)
    for i in range(2,9):
        fill_material(page,"M"+str(i),"Sample material "+str(i),1,"pcs",100)
    expected = "₹710.08"
    assert page.locator("#m-total-display").inner_text() == expected
    injected = 'synthetic" data-probe="literal'
    page.evaluate("name => addMaterialRow(name)", injected)
    assert page.locator("#mdesc-M9").input_value() == injected
    assert page.locator("[data-probe]").count() == 0
    page.locator("#row-M9 .del-btn").click()
    page.locator("#mrate-M1").fill("1e300")
    page.locator('#form-material button[onclick="previewBill(\'material\')"]').click()
    assert "too large" in page.locator("#m-bill-error").inner_text()
    page.locator("#mrate-M1").fill("10.075")
    with page.expect_popup() as launched:
        page.locator('#form-material button[onclick="printBill(\'material\')"]').click()
    check_pdf(launched.value, expected)
    assert not errors, errors
    ctx.close()

    # A rounded display used to turn nonzero factors into literal zeroes
    # (while charging a positive amount). Keep the same exact factors in the
    # editor, preview and print document without changing paise arithmetic.
    ctx, page, errors = synthetic_page(browser)
    page.locator("#tab-material").click()
    fill_header(page, "m")
    fill_material(page, "M1", PROBE, "0.0000001", "pcs", "1e7")
    fill_material(page, "M2", "Small rate", "1e7", "pcs", "1e-7")
    assert page.locator("#m-total-display").inner_text() == "₹2"
    page.locator('#form-material button[onclick="previewBill(\'material\')"]').click()
    material_rows = page.locator("#modal tbody tr")
    assert material_rows.nth(0).locator("td").nth(2).inner_text() == "0.0000001 pcs"
    assert material_rows.nth(1).locator("td").nth(3).inner_text() == "₹0.0000001"
    with page.expect_popup() as launched:
        page.locator("#modal-body button[onclick='doPrint()']").click()
    assert launched.value.locator("tbody tr").nth(0).locator("td").nth(2).inner_text() == "0.0000001 pcs"
    assert launched.value.locator("tbody tr").nth(1).locator("td").nth(3).inner_text() == "₹0.0000001"
    check_pdf(launched.value, "₹2")
    assert not errors, errors
    ctx.close()

    ctx, page, errors = synthetic_page(browser)
    fill_header(page, "l")
    fill_labour(page, "L1", PROBE, 1, "1e-7", "rft", "1e7")
    assert page.locator("#ltot-L1").inner_text() == "0.000000328 rft"
    assert page.locator("#l-total-display").inner_text() == "₹3.28"
    page.locator('#form-labour button[onclick="previewBill(\'labour\')"]').click()
    labour_row = page.locator("#modal tbody tr").first
    assert labour_row.locator("td").nth(3).inner_text() == "0.0000001"
    assert labour_row.locator("td").nth(5).inner_text() == "0.000000328 rft"
    with page.expect_popup() as launched:
        page.locator("#modal-body button[onclick='doPrint()']").click()
    assert launched.value.locator("tbody tr").first.locator("td").nth(5).inner_text() == "0.000000328 rft"
    check_pdf(launched.value, "₹3.28")
    assert not errors, errors
    ctx.close()

    ctx, page, errors = synthetic_page(browser, width=390)
    fill_header(page,"l")
    fill_labour(page,"L1",PROBE,1,2,"rft",10)
    page.locator('#form-labour button[onclick="previewBill(\'labour\')"]').click()
    assert page.locator("#modal").is_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    ctx.close()
    # Switching the measurement mode must not silently erase an entered
    # width/depth. Hidden dimensions must never participate in the active
    # formula, and intentionally clearing one must not resurrect old data.
    ctx, page, errors = synthetic_page(browser)
    fill_header(page, "l")
    fill_labour(page, "L1", PROBE, 1, 2, "cft", 10, height=3, depth=4)
    assert page.locator("#l-total-display").inner_text() == "₹240"
    page.locator("#ltype-L1").select_option("rft")
    assert page.locator("#lht-L1").count() == 0
    assert page.locator("#ldepth-L1").count() == 0
    assert page.locator("#l-total-display").inner_text() == "₹65.60"
    preview = page.locator('#form-labour button[onclick="previewBill(\'labour\')"]')
    preview.click()
    assert page.locator("#modal tbody tr").first.locator("td").nth(3).inner_text() == "2"
    page.locator("#modal-body button[onclick='closeModal()']").click()
    page.locator("#ltype-L1").select_option("cft")
    assert page.locator("#lht-L1").input_value() == "3"
    assert page.locator("#ldepth-L1").input_value() == "4"
    assert page.locator("#l-total-display").inner_text() == "₹240"
    page.locator("#ltype-L1").select_option("sqft")
    assert page.locator("#ldepth-L1").count() == 0
    assert page.locator("#l-total-display").inner_text() == "₹645.60"
    page.locator("#lht-L1").fill("5")
    page.locator("#ltype-L1").select_option("cft")
    assert page.locator("#lht-L1").input_value() == "5"
    assert page.locator("#ldepth-L1").input_value() == "4"
    assert page.locator("#l-total-display").inner_text() == "₹400"
    preview.click()
    assert page.locator("#modal tbody tr").first.locator("td").nth(3).inner_text().splitlines() == ["2", "W: 5", "D: 4"]
    with page.expect_popup() as launched:
        page.locator("#modal-body button[onclick='doPrint()']").click()
    assert launched.value.locator("tbody tr").first.locator("td").nth(3).inner_text().splitlines() == ["2", "W: 5", "D: 4"]
    check_pdf(launched.value, "₹400")
    page.locator("#modal-body button[onclick='closeModal()']").click()
    page.locator("#ldepth-L1").fill("")
    page.locator("#ltype-L1").select_option("rft")
    page.locator("#ltype-L1").select_option("cft")
    assert page.locator("#ldepth-L1").input_value() == ""
    preview.click()
    assert "positive depth" in page.locator("#l-bill-error").inner_text()
    assert page.locator("#modal").is_hidden()
    page.locator("#row-L1 .del-btn").click()
    page.locator('#form-labour button[onclick="addLabourRow()"]').first.click()
    page.locator("#ltype-L4").select_option("cft")
    assert page.locator("#lht-L4").input_value() == ""
    assert page.locator("#ldepth-L4").input_value() == ""
    assert not errors, errors
    ctx.close()
    # Longer bills must not drop or repeat any item as the print table
    # spans A4 pages. The header repeats; the total, notes and signatory
    # must only appear once, after the final line.
    ctx, page, errors = synthetic_page(browser)
    page.locator("#tab-material").click()
    fill_header(page, "m")
    page.locator("#m-notes").fill("Synthetic notes at end.")
    for _ in range(39):
        page.locator('#form-material button[onclick="addMaterialRow()"]').first.click()
    for i in range(1, 43):
        fill_material(page, "M" + str(i), f"MAT-{i:03d}: Fictional sample", 1, "pcs", 100)
    expected = "₹4,200"
    assert page.locator("#m-total-display").inner_text() == expected
    with page.expect_popup() as launched:
        page.locator('#form-material button[onclick="printBill(\'material\')"]').click()
    popup = launched.value
    popup.locator(".bill-sign-name").wait_for()
    with tempfile.TemporaryDirectory() as tmp:
        pdf = Path(tmp) / "synthetic-long.pdf"
        popup.pdf(path=str(pdf), format="A4", print_background=True, prefer_css_page_size=True)
        with fitz.open(pdf) as document:
            assert len(document) > 1
            pages = [" ".join(p.get_text().split()) for p in document]
            assert all(pages), "unexpected blank page"
            for pdf_page in document:
                assert abs(pdf_page.rect.width - 595.28) < 2
                assert abs(pdf_page.rect.height - 841.89) < 2
            text = " ".join(pages)
            positions = []
            for i in range(1, 43):
                marker = f"MAT-{i:03d}:"
                assert text.count(marker) == 1, marker
                positions.append(text.index(marker))
            assert positions == sorted(positions), "out-of-order invoice lines"
            assert text.count("TOTAL PAYABLE AMOUNT") == 1
            assert text.count("Synthetic notes at end.") == 1
            assert text.count("Authorized Signatory & Stamp") == 1
            assert (positions[-1] < text.index("TOTAL PAYABLE AMOUNT")
                    < text.index(expected) < text.index("Synthetic notes at end.")
                    < text.index("Authorized Signatory & Stamp"))
            for continuation in pages[1:]:
                if "MAT-" in continuation:
                    assert "Description" in continuation, "missing repeated heading"
            print(f"PASS: 42 material lines across {len(document)} A4 pages; order, totals and signatory intact.")
    popup.close()
    assert not errors, errors
    ctx.close()
    browser.close()

print("PASS: empty/partial/negative/oversized validation; markup/attribute escaping; decimal paise totals and exact small factors; labour preview+print; eight-row material direct print and first-page A4 signature; 390px preview; measurement switching and cleared/deleted row isolation; multiple-page print fidelity. No real customer data.")
