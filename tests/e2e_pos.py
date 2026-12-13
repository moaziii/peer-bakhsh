"""Phase 2 browser end-to-end test: member card (QR decoded back), POS (pair, PIN vault, member sale, offline sale + sync, lock/unlock), store console pages.
Usage: BASE=http://localhost:3222 CREDS=path/to/FIRST_RUN_CREDENTIALS.txt python3 tests/e2e_pos.py [shots_dir]"""
import os, sys, json, time, re, urllib.request, tempfile
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:3000"); CREDS = os.environ["CREDS"]; SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
creds = {l.split()[0]: l.split()[2] for l in open(CREDS).read().splitlines()[1:] if len(l.split()) >= 3}
PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="

def call(m, u, b=None, tok=None):
    r = urllib.request.Request(BASE + u, method=m, data=json.dumps(b).encode() if b is not None else None, headers={"Content-Type": "application/json", **({"Authorization": "Bearer " + tok} if tok else {})})
    try:
        with urllib.request.urlopen(r) as f: return json.loads(f.read() or b"{}")
    except urllib.error.HTTPError as e: raise AssertionError(f"{m} {u} -> {e.code} {e.read()[:200]}")
def login(u, p=None):
    a = call("POST", "/api/admin/login", {"username": u, "password": p or creds[u]}); return call("POST", "/api/admin/verify2fa", {"challenge": a["challenge"], "code": a["devCode"]})["token"]

sfx = str(int(time.time()))[-6:]
adm = login("admin"); cm = login("committee1"); ve = login("verifier1")
for u, r in (("mgr" + sfx, "store_manager"), ("cash" + sfx, "cashier")): call("POST", "/api/admin/users", {"username": u, "name": u, "role": r, "password": "Passw0rd!" + u}, adm)
MG, CA = "mgr" + sfx, "cash" + sfx; mg = login(MG, "Passw0rd!" + MG)
mobile = "0300" + sfx + "9"; cnic = "35202" + sfx + "1" + "3"
o = call("POST", "/api/otp/request", {"mobile": mobile}); tok = call("POST", "/api/otp/verify", {"mobile": mobile, "code": o["devCode"]})["token"]
app = call("POST", "/api/applications", {"applicant": {"fullName": "Amina Bibi", "guardianName": "Rafiq Ahmed", "cnic": cnic, "dob": "1985-04-12", "mobile": mobile, "maritalStatus": "widowed"}, "address": {"text": "House 1 Street 2", "area": "Test", "lat": 32.1, "lng": 74.1},
    "family": {"size": 5, "children": 3, "elderly": 0, "widows": 1, "orphans": 2, "disabled": 0, "chronicIllness": False}, "economy": {"monthlyIncome": 9000, "earners": 1, "incomeSource": "x", "housing": "rented", "debt": 0},
    "needs": {"items": ["ration"], "emergency": False, "note": ""}, "references": [{"name": "Ref One", "phone": "03001112223", "relation": "n"}], "docs": [{"type": t, "dataUrl": PNG} for t in ("cnic_front", "cnic_back", "utility_bill")], "consent": {"accepted": True}}, tok)
call("POST", f"/api/admin/applications/{app['ref']}/call", {"with": "applicant", "outcome": "verified", "notes": "ok", "checklist": {}}, ve)
call("POST", f"/api/admin/applications/{app['ref']}/decision", {"action": "approve", "reason": "Verified by call"}, cm)
st = call("GET", "/api/admin/settings", None, adm); st["store"]["monthlyCapAmount"] = 1000; st["store"]["discountPercent"] = 50; call("PUT", "/api/admin/settings", st, adm)
rice = call("POST", "/api/admin/items", {"sku": "RICE" + sfx, "nameEn": "Rice 5kg", "nameUr": "چاول 5 کلو", "price": 1000, "qty": 10, "unit": "bag"}, mg)
sugar = call("POST", "/api/admin/items", {"sku": "SUG" + sfx, "nameEn": "Sugar 1kg", "nameUr": "چینی 1 کلو", "price": 150, "qty": 20, "minStock": 5, "unit": "kg"}, mg)
series = chr(65 + int(sfx) % 26) + chr(65 + (int(sfx) // 26) % 26)
dv = call("POST", "/api/admin/devices", {"name": "Counter 1", "series": series}, mg)
card_no = call("GET", "/api/applications/mine", None, tok)["applications"][0]["card"]["no"]

errors = []
def shot(p, n):
    if SHOTS: os.makedirs(SHOTS, exist_ok=True); p.screenshot(path=os.path.join(SHOTS, n + ".png"), full_page=True)
def ui_login(page, u, pw):
    page.goto(BASE + "/#/admin/login"); page.wait_for_selector("#lu")
    page.fill("#lu", u); page.fill("#lp", pw); page.click("#l1 button"); page.wait_for_selector(".demo-code")
    page.fill("#lc", page.inner_text(".demo-code").strip()); page.click("#l2 button")

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = b.new_context(bypass_csp=True, viewport={"width": 1280, "height": 900}); ctx.grant_permissions([])
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" and "fonts" not in m.text and "ERR_" not in m.text and "Failed to load resource" not in m.text else None)

    # ---- A. beneficiary sees a digital card; QR decodes back to the signed token
    page.goto(BASE + "/#/status"); page.wait_for_selector("#o-m, input[type=tel], input")
    page.evaluate("t => sessionStorage.setItem('pb_at', t)", tok); page.goto(BASE + "/#/status"); page.reload(); page.wait_for_selector(".mcard", timeout=8000)
    assert "Amina" in page.inner_text(".mcard") or "Amina" in page.inner_text("main")
    assert page.query_selector(".mc-qr svg"), "QR present"
    shot(page, "p2-01-card-pending")
    call("POST", f"/api/admin/cards/{card_no}/handover", {"cnicLast4": cnic[-4:], "photo": PNG}, mg)
    page.reload(); page.wait_for_selector(".mcard:not(.dim)", timeout=8000)
    payload = call("GET", "/api/admin/cards/" + card_no, None, mg)["payload"]
    png = os.path.join(tempfile.mkdtemp(), "qr.png"); page.locator(".mc-qr svg").first.screenshot(path=png, scale="device")
    import cv2
    val, _, _ = cv2.QRCodeDetector().detectAndDecode(cv2.imread(png))
    assert val == payload, f"QR decode mismatch: {val!r} vs {payload!r}"
    shot(page, "p2-02-card-active")
    print("✓ beneficiary card renders; QR decoded from the screen equals the signed token")

    # ---- B. POS: sign in, pair, PIN, member sale
    page.evaluate("sessionStorage.removeItem('pb_at')")
    ui_login(page, CA, "Passw0rd!" + CA); page.wait_for_selector(".shell, .atop", timeout=8000)
    page.goto(BASE + "/#/pos"); page.wait_for_selector("#pf")
    page.fill("#pf input", dv["pairCode"]); page.click("#pf button"); page.wait_for_selector("#pn")
    page.fill("#pn input[name=p]", "123456"); page.fill("#pn input[name=p2]", "123456"); page.click("#pn button"); page.wait_for_selector(".pos-app", timeout=15000)
    page.click("[data-tab=shift]"); page.wait_for_selector("#so"); page.fill("#so input", "500"); page.click("#so button"); page.wait_for_selector(".pos-tiles .tile")
    assert page.inner_text("#pstat").strip().startswith("Online") or "آن لائن" in page.inner_text("#pstat")
    page.click("#cm"); page.wait_for_selector("#cp")
    page.fill("#cn", card_no); page.fill("#cc", "XXX-XXX"); page.click("#cg"); page.wait_for_selector("#cmsg .banner.bad")   # wrong code is refused
    page.fill("#cp", payload); page.press("#cp", "Enter"); page.wait_for_selector(".cust-box.member")
    assert "Amina" in page.inner_text(".cust-box.member")
    page.click(f".tile[data-id='{rice['id']}']"); page.click(f".tile[data-id='{sugar['id']}']"); page.click(f".tile[data-id='{sugar['id']}']")
    tot = page.inner_text(".trow.big b"); assert "650" in tot, tot            # member prices: rice 500 + sugar 2 x 75
    shot(page, "p2-03-pos-cart")
    page.click("#pay"); page.wait_for_selector("#td"); page.fill("#td", "700"); page.click("#ok"); page.wait_for_selector(".receipt")
    assert "650" in page.inner_text(".receipt") and "50" in page.inner_text(".receipt")
    shot(page, "p2-04-receipt")
    page.click("#rn"); page.wait_for_timeout(300)
    deadline = time.time() + 6
    while time.time() < deadline and len(call("GET", "/api/admin/sales", None, mg)["items"]) < 1: time.sleep(.3)
    assert len(call("GET", "/api/admin/sales", None, mg)["items"]) == 1, "online sale reached the server"
    print("✓ POS: pair → PIN → open shift → wrong code refused → QR accepted → member prices → receipt → synced")

    # ---- C. offline sale queues, then syncs when back online
    ctx.set_offline(True); page.wait_for_timeout(300)
    assert "Offline" in page.inner_text("#pstat") or "آف لائن" in page.inner_text("#pstat")
    page.fill("#ps", "Sugar"); page.click(f".tile[data-id='{sugar['id']}']")
    page.click("#pay"); page.wait_for_selector("#td"); page.fill("#td", "150"); page.click("#ok"); page.wait_for_selector(".receipt")
    assert page.query_selector(".banner.info"), "offline banner"
    shot(page, "p2-05-offline-sale"); page.click("#rn"); page.wait_for_timeout(300)
    assert len(call("GET", "/api/admin/sales", None, mg)["items"]) == 1, "not yet on the server"
    assert "1" in page.inner_text("#pstat")
    ctx.set_offline(False); page.evaluate("window.dispatchEvent(new Event('online'))")
    deadline = time.time() + 10
    while time.time() < deadline and len(call("GET", "/api/admin/sales", None, mg)["items"]) < 2: time.sleep(.4)
    assert len(call("GET", "/api/admin/sales", None, mg)["items"]) == 2, "offline sale synced after reconnect"
    left = [i for i in call("GET", "/api/admin/items", None, mg)["items"] if i["id"] == sugar["id"]][0]["qty"]; assert left == 17, left
    print("✓ offline sale saved on device, synced after reconnect, stock reduced once")

    # ---- D. lock / unlock, offline unlock without a server session
    page.click("#lk"); page.wait_for_selector("#pn")
    page.fill("#pn input[name=p]", "000000"); page.click("#pn button"); page.wait_for_selector(".toast.bad")
    page.fill("#pn input[name=p]", "123456"); page.click("#pn button"); page.wait_for_selector(".pos-app")
    page.evaluate("sessionStorage.removeItem('pb_st')"); page.click("#lk"); page.wait_for_selector("#off")
    ctx.set_offline(True); page.click("#off"); page.wait_for_selector("#pn")
    page.fill("#pn input[name=p]", "123456"); page.click("#pn button"); page.wait_for_selector(".pos-app")
    page.click("[data-tab=sell]"); page.wait_for_selector(".pos-tiles .tile"); ctx.set_offline(False)
    print("✓ PIN lock/unlock works; unlock works offline with no server session")

    # ---- E. store console pages
    page.evaluate("sessionStorage.clear()"); ui_login(page, MG, "Passw0rd!" + MG); page.wait_for_selector(".kpis", timeout=8000)
    shot(page, "p2-06-manager-dashboard")
    for route in ["items", "cards", "sales", "shifts", "alerts", "reports", "devices"]:
        page.goto(BASE + "/#/admin/" + route); page.wait_for_selector(".atop h1", timeout=8000); page.wait_for_timeout(400)
        txt = page.inner_text("#am"); assert not re.search(r"\b(adm|it|sl|sh|al|dv|rp|card|pos)\.[a-z_]+", txt), f"raw key on {route}: {re.findall(r'[a-z]+\.[a-z_.]+', txt)[:3]}"
        shot(page, "p2-07-" + route)
    page.goto(BASE + "/#/admin/cards/" + card_no); page.wait_for_selector(".mcard"); shot(page, "p2-08-card-admin")
    page.goto(BASE + "/#/admin/alerts"); page.wait_for_timeout(500)
    # english + mobile sanity
    page.evaluate("localStorage.setItem('pb_lang','en')"); page.goto(BASE + "/#/admin/items"); page.reload(); page.wait_for_selector("#ir tr")
    mp = ctx.new_page(); mp.set_viewport_size({"width": 390, "height": 800}); mp.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    mp.goto(BASE + "/#/pos"); mp.wait_for_selector(".pos-gate, .pos-app"); mp.wait_for_timeout(500)
    assert mp.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "mobile overflow on POS gate"
    print("✓ store console pages render (items, cards, sales, shifts, alerts, report, devices), no raw keys, mobile OK")
    b.close()

real = [e for e in errors if "favicon" not in e]
assert not real, "browser errors: " + "\n".join(real[:8])
print("\nALL PHASE 2 BROWSER CHECKS PASSED")
