"""Browser end-to-end test (Playwright + Chrome).
Usage: BASE=http://localhost:3222 CREDS=data/FIRST_RUN_CREDENTIALS.txt python3 tests/e2e_browser.py [shots_dir]"""
import os, sys, struct, zlib, tempfile, re
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:3000")
CREDS = os.environ.get("CREDS", "data/FIRST_RUN_CREDENTIALS.txt")
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
creds = {}
for line in open(CREDS).read().splitlines()[1:]:
    p = line.split()
    if len(p) >= 3: creds[p[0]] = p[2]

def png(path, w=900, h=600):
    raw = b"".join(b"\x00" + b"".join(bytes([(x * 255 // w), (y * 255 // h), 120]) for x in range(w)) for y in range(h))
    def ch(t, d): c = struct.pack(">I", len(d)) + t + d; return c + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b""))

tmp = tempfile.mkdtemp(); img = os.path.join(tmp, "doc.png"); png(img)
errors = []
def shot(page, name):
    if SHOTS: os.makedirs(SHOTS, exist_ok=True); page.screenshot(path=os.path.join(SHOTS, name + ".png"), full_page=True)

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(bypass_csp=True, viewport={"width": 1280, "height": 900}, geolocation={"latitude": 32.1617, "longitude": 74.1883}, permissions=["geolocation"])
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e) + " @ " + (getattr(e, "stack", "") or "")[:300]))
    page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" and "fonts" not in m.text and "ERR_" not in m.text and "Failed to load resource" not in m.text else None)

    # ---- public pages, Urdu default
    page.goto(BASE + "/#/"); page.wait_for_selector("h1")
    assert page.get_attribute("html", "dir") == "rtl", "default should be RTL Urdu"
    assert "پانی" in page.inner_text("h1")
    shot(page, "01-home-ur")
    for r in ["about", "programs", "store", "donate", "transparency", "news", "contact", "volunteer", "status", "apply"]:
        page.goto(BASE + "/#/" + r); page.wait_for_selector("main h1", timeout=5000)
        txt = page.inner_text("main")
        assert not re.search(r"\b(nav|adm|wz|f|err|stat|don|ct|tr)\.[a-z_]+", txt), f"untranslated key on {r}: {re.findall(r'[a-z]+\\.[a-z_.]+', txt)[:3]}"
    print("✓ all 10 public pages render, Urdu RTL, no raw i18n keys")
    page.goto(BASE + "/#/"); page.click("#lang"); page.wait_for_function("document.documentElement.dir==='ltr'")
    assert "water" in page.inner_text("h1").lower(); shot(page, "02-home-en")
    print("✓ language toggle → English LTR")

    # ---- apply (English UI for readable selectors)
    page.goto(BASE + "/#/apply"); page.fill("#o-m", "0300 4567890"); page.click("#otp1 button")
    code = page.inner_text(".demo-code"); page.fill("#o-c", code); page.click("#otp2 button[type=submit]")
    page.wait_for_selector("#wz")
    page.click("#next"); assert page.locator(".field.err").count() >= 3, "empty step must show errors"
    shot(page, "03-wizard-errors")
    f = lambda p, v: page.fill(f'[data-p="{p}"]', v)
    f("applicant.fullName", "Test Beneficiary"); f("applicant.guardianName", "Test Father"); f("applicant.cnic", "35202-1234567-1")
    f("applicant.dob", "1988-03-04"); page.select_option('[data-p="applicant.maritalStatus"]', "widowed"); page.click("#next")
    f("address.area", "Mohalla Test"); f("address.text", "House 7, Street 3, Mohalla Test"); page.click("#gps"); page.wait_for_function("document.querySelector('#gpsout').textContent.includes('32.16')"); page.click("#next")
    f("family.size", "5"); f("family.children", "3"); f("family.elderly", "1"); f("family.widows", "1"); f("family.orphans", "2"); page.click("#next")
    f("economy.monthlyIncome", "9000"); f("economy.earners", "1"); f("economy.incomeSource", "Daily wage"); page.select_option('[data-p="economy.housing"]', "rented"); f("economy.debt", "20000"); page.click("#next")
    page.check('[data-need="ration"]'); page.check('[data-p="needs.emergency"]'); page.click("#next")
    for d in ["cnic_front", "cnic_back", "utility_bill"]:
        page.set_input_files(f'[data-doc="{d}"]', img); page.wait_for_selector(f'[data-f="docs.{d}"].has')
    page.check('[data-p="cnicConfirm"]'); shot(page, "04-wizard-docs"); page.click("#next")
    f("references.0.name", "Neighbour One"); f("references.0.phone", "0301 2223334"); page.click("#next")
    page.check('[data-p="consent.accepted"]'); page.click("#next")
    page.wait_for_selector(".num[style*='2rem']"); ref = page.inner_text(".num[style*='2rem']"); assert re.match(r"PB-A-\d{6}", ref), ref
    shot(page, "05-submitted"); print("✓ full application submitted via OTP + wizard →", ref)

    # ---- status lookup (token still in session)
    page.goto(BASE + "/#/status"); page.wait_for_selector("article[data-ref]")
    assert ref in page.inner_text("article") and "Under review" in page.inner_text("article")
    shot(page, "06-status"); print("✓ applicant sees status; no score/flags exposed on public page:", "score" not in page.inner_text("main").lower())

    # ---- offline queue: go offline, submit contact form, come back
    page.goto(BASE + "/#/contact"); page.wait_for_selector("#cf"); ctx.set_offline(True)
    page.fill('#cf [name=name]', "Offline Tester"); page.fill('#cf [name=phone]', "03001112223"); page.fill('#cf [name=message]', "Sent while offline"); page.click("#cf button")
    page.wait_for_selector(".net.show b"); assert page.inner_text(".net b") == "1"; shot(page, "07-offline-pending")
    ctx.set_offline(False); page.wait_for_function("!document.querySelector('.net.show')", timeout=45000)
    print("✓ offline submit queued in IndexedDB, indicator shown, auto-synced on reconnect")

    # ---- staff console
    ap = ctx.new_page(); ap.on("pageerror", lambda e: errors.append("admin pageerror: " + str(e) + " @ " + (getattr(e, "stack", "") or "")[:300]))
    ap.goto(BASE + "/#/admin/login"); ap.fill("#lu", "committee1"); ap.fill("#lp", creds["committee1"]); ap.click("#l1 button")
    ap.wait_for_selector(".demo-code"); ap.fill("#lc", ap.inner_text(".demo-code")); ap.click("#l2 button")
    ap.wait_for_selector(".kpis"); shot(ap, "08-dashboard")
    ap.goto(BASE + "/#/admin/applications"); ap.wait_for_selector("#rows tr.click"); shot(ap, "09-queue")
    ap.click(f'#rows tr[data-ref="{ref}"]'); ap.wait_for_selector(".dial"); shot(ap, "10-detail")
    assert "advice only" in ap.inner_text("main").lower() or "Advice only" in ap.inner_text("main")
    ap.once("dialog", lambda d: d.accept()); ap.fill('#decf [name=reason]', "Approving without verification for test"); ap.click('[data-act=approve]')
    ap.wait_for_selector(".toast"); assert "verif" in ap.inner_text("#toasts").lower(), "approve must be blocked without verification"
    print("✓ committee: approval blocked until verification (or written override)")
    # verifier logs a call, committee approves
    vp = ctx.new_page(); vp.goto(BASE + "/#/admin/login"); vp.fill("#lu", "verifier1"); vp.fill("#lp", creds["verifier1"]); vp.click("#l1 button")
    vp.wait_for_selector(".demo-code"); vp.fill("#lc", vp.inner_text(".demo-code")); vp.click("#l2 button"); vp.wait_for_selector(".kpis")
    vp.goto(BASE + "/#/admin/applications/" + ref); vp.wait_for_selector("#callf")
    vp.check('#callf [name=identity]'); vp.fill('#callf [name=notes]', "Confirmed by phone"); vp.click("#callf button"); vp.wait_for_selector(".tl .badge.b-verified")
    assert vp.locator("#decf").count() == 0, "verifier must not see decision controls"
    print("✓ verifier logged call; has no approve/reject controls")
    ap.reload(); ap.wait_for_selector("#decf"); ap.once("dialog", lambda d: d.accept()); ap.fill('#decf [name=reason]', "Verified by call"); ap.click('[data-act=approve]')
    ap.wait_for_selector(".banner.ok"); assert re.search(r"PB-\d{5}", ap.inner_text("main")); shot(ap, "11-approved")
    ap.goto(BASE + "/#/admin/outbox"); ap.wait_for_selector("table.t"); assert "approved" in ap.inner_text("main").lower() or "منظور" in ap.inner_text("main")
    ap.goto(BASE + "/#/admin/audit"); ap.wait_for_selector("#ar tr"); assert "Chain intact" in ap.inner_text("main"); shot(ap, "12-audit")
    print("✓ approval → beneficiary ID, message queued in outbox, audit chain intact")
    # mobile viewport
    m = b.new_context(viewport={"width": 390, "height": 800}, is_mobile=True).new_page(); m.goto(BASE + "/#/"); m.wait_for_selector("h1")
    assert m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "horizontal overflow on mobile"; shot(m, "13-mobile-home")
    m.goto(BASE + "/#/apply"); m.wait_for_selector("#otp1"); assert m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"); print("✓ mobile 390px: no horizontal overflow")
    b.close()

print("JS errors:", errors if errors else "none")
sys.exit(1 if errors else 0)
