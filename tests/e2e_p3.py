"""Phase 3 browser end-to-end: purchasing, payables, accounts/ledger, helpline workflow, FAQ, public ticket status + feedback.
Usage: BASE=http://localhost:3333 CREDS=path/to/FIRST_RUN_CREDENTIALS.txt python3 tests/e2e_p3.py [shots_dir]"""
import os, sys, json, time, re, urllib.request
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:3000"); CREDS = os.environ["CREDS"]; SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
creds = {l.split()[0]: l.split()[2] for l in open(CREDS).read().splitlines()[1:] if len(l.split()) >= 3}
def call(m, u, b=None, tok=None):
    r = urllib.request.Request(BASE + u, method=m, data=json.dumps(b).encode() if b is not None else None, headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + tok} if tok else {})})
    try:
        with urllib.request.urlopen(r) as f: return json.loads(f.read() or b"{}")
    except urllib.error.HTTPError as e: raise AssertionError(f"{m} {u} -> {e.code} {e.read()[:200]}")
def login(u, p=None):
    a = call("POST", "/api/admin/login", {"username": u, "password": p or creds[u]}); return call("POST", "/api/admin/verify2fa", {"challenge": a["challenge"], "code": a["devCode"]})["token"]

sfx = str(int(time.time()))[-6:]; today = time.strftime("%Y-%m-%d", time.gmtime(time.time() + 5 * 3600))
adm = login("admin")
item = call("POST", "/api/admin/items", {"sku": "E3" + sfx, "nameEn": "Lentils 1kg", "nameUr": "دال 1 کلو", "price": 400, "cost": 300, "qty": 5, "unit": "kg"}, adm)
sup = call("POST", "/api/admin/suppliers", {"name": "Zia Wholesale " + sfx, "phone": "03001230000"}, adm)
po = call("POST", "/api/admin/purchase-orders", {"supplierId": sup["id"], "lines": [{"itemId": item["id"], "qty": 20, "unitCost": 280}]}, adm)
call("POST", f"/api/admin/purchase-orders/{po['no']}/action", {"action": "submit"}, adm)
call("POST", "/api/admin/ledger", {"kind": "income", "fund": "general", "category": "donation", "amount": 50000, "note": "Seed donation", "date": today}, adm)
tk = call("POST", "/api/contact", {"type": "inquiry", "name": "Nazia", "phone": "03217654321", "message": "I need help with my water connection, urgent"})

errors = []
def shot(p, n):
    if SHOTS: os.makedirs(SHOTS, exist_ok=True); p.screenshot(path=os.path.join(SHOTS, n + ".png"), full_page=True)
def ui_login(page, u, pw):
    page.goto(BASE + "/#/admin/login"); page.wait_for_selector("#lu")
    page.fill("#lu", u); page.fill("#lp", pw); page.click("#l1 button"); page.wait_for_selector(".demo-code")
    page.fill("#lc", page.inner_text(".demo-code").strip()); page.click("#l2 button"); page.wait_for_selector(".shell")
RAW = re.compile(r"\b(po|led|acc|tk|tks|faq|fb|pay|sup|cat|adm|e|al|mv)\.[a-z_]{3,}\b")
def no_raw(page, label):
    txt = page.inner_text("body"); m = RAW.findall(txt); bad = [x for x in RAW.finditer(txt) if "@" not in txt[max(0, x.start() - 1):x.start()] and not re.match(r"^[a-z]+\.(com|pk|org)$", x.group())]
    assert not bad, f"raw i18n key on {label}: {bad[0].group()}"
def go(page, h, sel): page.goto(BASE + "/#/admin/" + h); page.wait_for_selector(sel, timeout=8000); no_raw(page, h)

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(bypass_csp=True, viewport={"width": 1280, "height": 900}); ctx.add_init_script("if(!localStorage.getItem('pb_lang'))localStorage.setItem('pb_lang','en')"); page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" and "fonts" not in m.text and "ERR_" not in m.text and "Failed to load resource" not in m.text else None)
    ui_login(page, "admin", creds["admin"])
    nav = page.inner_text(".side nav")
    for w in ("Suppliers", "Purchase orders", "Payables", "Accounts", "Ledger", "FAQ"): assert w in nav, "nav " + w

    # A. suppliers + PO list + detail + receive goods in the UI
    go(page, "suppliers", "table.t"); assert "Zia Wholesale" in page.inner_text("main"); shot(page, "p3-01-suppliers")
    go(page, "purchases", "tr[data-no]"); page.click(f"tr[data-no='{po['no']}']"); page.wait_for_selector("#prc"); assert "5,600" in page.inner_text("main") or "5600" in page.inner_text("main"); shot(page, "p3-02-po")
    page.click("#prc"); page.wait_for_selector("#gf"); page.fill("tr.gl [name=received]", "20"); page.fill("#gf [name=invoiceNo]", "ZW-" + sfx); page.click("#gf button.btn-primary")
    page.wait_for_function("document.body.innerText.includes('Fully received') || document.body.innerText.includes('Received')", timeout=8000); page.wait_for_timeout(500)
    assert call("GET", f"/api/admin/purchase-orders/{po['no']}", None, adm)["po"]["status"] == "received"
    assert [i for i in call("GET", "/api/admin/items?q=Lentils", None, adm)["items"] if i["id"] == item["id"]][0]["qty"] == 25, "stock +20 from GRN"

    # B. payables: pay part from the General fund
    go(page, "payables", "[data-pay]"); page.click("[data-pay]"); page.wait_for_selector("#pf"); page.fill("#pf [name=amount]", "1000"); page.select_option("#pf [name=fund]", "general"); page.click("#pf button.btn-primary")
    page.wait_for_timeout(700); bill = [x for x in call("GET", "/api/admin/bills", None, adm)["items"] if x["supplierId"] == sup["id"]][0]; assert bill["paid"] == 1000 and bill["status"] == "partial"; shot(page, "p3-03-payables")
    # restricted fund must be refused in the UI with a readable message
    page.click("[data-pay]"); page.wait_for_selector("#pf"); page.select_option("#pf [name=fund]", "zakat"); page.click("#pf button.btn-primary")
    page.wait_for_function("[...document.querySelectorAll('.toast')].some(x => x.innerText.toLowerCase().includes('restricted'))", timeout=5000)
    page.keyboard.press("Escape")

    # C. accounts summary + ledger add income + CSV
    go(page, "accounts", ".kpi"); page.wait_for_function("document.querySelector('main').innerText.includes('Zakat')", timeout=6000); body = page.inner_text("main"); assert "Zakat" in body and "General" in body; shot(page, "p3-04-accounts")
    go(page, "ledger", "#lr tr"); page.click("#li"); page.wait_for_selector("#ef"); page.fill("#ef [name=amount]", "777"); page.fill("#ef [name=note]", "UI income entry"); page.click("#ef button.btn-primary")
    page.wait_for_function("document.querySelector('#lr').innerText.includes('UI income entry')", timeout=6000); shot(page, "p3-05-ledger")
    with page.expect_download(timeout=8000) as dl: page.click("#lc")
    assert dl.value.suggested_filename == "ledger.csv"

    # D. helpline workflow in the UI: reply, resolve, then the caller rates it publicly
    go(page, "inbox", "tr[data-id]"); page.click("tr[data-id]"); page.wait_for_selector("#tdf"); assert "Suggestion" in page.inner_text(".modal, dialog, #modal, body")
    page.select_option("#tdf [name=status]", "in_progress"); page.fill("#tdf [name=reply]", "We will send a technician tomorrow morning."); page.click("#tdf button.btn-primary"); page.wait_for_timeout(700)
    page.click("tr[data-id]"); page.wait_for_selector("#tdf"); page.select_option("#tdf [name=status]", "resolved"); page.fill("#tdf [name=reply]", "Connection repaired. Please confirm."); page.click("#tdf button.btn-primary"); page.wait_for_timeout(700)
    tl = call("GET", "/api/admin/tickets?status=resolved", None, adm); t0 = [x for x in tl["items"] if x["no"] == tk["no"]][0]; code = t0["survey"]["code"]; shot(page, "p3-06-inbox")
    go(page, "faq", "table.t"); page.wait_for_function("document.querySelector('main').innerText.includes('How do I apply')", timeout=6000); shot(page, "p3-07-faq-admin")

    # E. public pages (no login): FAQ, ticket status, feedback; Urdu too
    pub = ctx.new_page(); pub.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pub.goto(BASE + "/#/faq"); pub.wait_for_selector("details"); assert "apply" in pub.inner_text("main").lower(); pub.click("details summary"); shot(pub, "p3-08-faq")
    pub.goto(BASE + "/#/ticket"); pub.wait_for_selector("#tf"); pub.fill("#tn", tk["no"]); pub.fill("#tp", "03217654321"); pub.click("#tf button"); pub.wait_for_selector("article.panel")
    txt = pub.inner_text("main"); assert "technician" in txt and "Resolved" in txt and "notes" not in txt.lower(); shot(pub, "p3-09-ticket")
    pub.fill("#tp", "03000000000"); pub.click("#tf button"); pub.wait_for_selector(".banner.bad")
    pub.goto(BASE + "/#/feedback?no=" + tk["no"]); pub.wait_for_selector("#ff"); pub.fill("#fc", code); pub.check("input[name=rating][value='5']"); pub.click("#ff button.btn-primary"); pub.wait_for_selector(".banner.ok", timeout=6000)
    assert call("GET", "/api/admin/tickets?status=resolved", None, adm)["items"][0]["survey"]["rating"] == 5
    pub.click("#lang") if pub.query_selector("#lang") else None; pub.wait_for_timeout(300); pub.goto(BASE + "/#/faq"); pub.wait_for_selector("details"); shot(pub, "p3-10-faq-ur"); assert re.search(r"[؀-ۿ]", pub.inner_text("main"))

    # F. Urdu admin pages: no raw keys; mobile overflow check
    page.evaluate("localStorage.setItem('pb_lang','ur')"); page.goto(BASE + "/#/admin/accounts"); page.reload(); page.wait_for_selector(".kpi"); assert re.search(r"[\u0600-\u06FF]", page.inner_text(".side nav"))
    for h, sel in (("accounts", ".kpi"), ("purchases", "tr[data-no]"), ("payables", "table.t"), ("inbox", "table.t"), ("ledger", "#lr tr")): go(page, h, sel)
    shot(page, "p3-11-accounts-ur")
    page.set_viewport_size({"width": 390, "height": 800})
    for h, sel in (("accounts", ".kpi"), ("ledger", "#lr tr"), ("inbox", "table.t")):
        page.goto(BASE + "/#/admin/" + h); page.wait_for_selector(sel); assert page.evaluate("(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('main *')].every(e => { if (e.closest('.tbl-wrap')) return true; const r = e.getBoundingClientRect(); return r.right <= w + 2 || r.width === 0; }); })()"), "mobile overflow " + h
    pub.set_viewport_size({"width": 390, "height": 800}); pub.goto(BASE + "/#/faq"); pub.wait_for_selector("details"); assert pub.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2"), "mobile overflow faq"
    b.close()
real = [e for e in errors if "favicon" not in e]
assert not real, "browser errors: " + "\n".join(real[:8])
print("ALL PHASE 3 BROWSER CHECKS PASSED")
