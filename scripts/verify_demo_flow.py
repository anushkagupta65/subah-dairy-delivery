"""
End-to-end check of the assessment flow against a running API.

    cd backend && npm run seed:demo && cd .. && python3 scripts/verify_demo_flow.py [http://localhost:5001/api]
    (set SUBAH_ADMIN_PASSWORD if the database was seeded with a custom SEED_ADMIN_PASSWORD)

WARNING: this changes data (it marks a delivery, moves the lockout into the past so
today's open stops become "missed delivery window"). Re-run `npm run seed:demo`
afterwards to get a clean demo state. Never point it at a database you care about.
"""
import json, sys, uuid, urllib.request, urllib.error
from datetime import datetime, timezone, timedelta

B = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5001/api"
def call(method, path, token=None, body=None):
    req = urllib.request.Request(B + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"content-type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read())
def otp(phone):
    call("POST", "/auth/request-otp", body={"phone": phone})
    return call("POST", "/auth/verify-otp", body={"phone": phone, "otp": "123456"})[1]["data"]["accessToken"]
def check(label, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + label + (f"  [{extra}]" if extra else "")); 
    if not cond: check.failed = True
check.failed = False

import os
admin = call("POST", "/auth/admin/login", body={"email": "admin@subah.test", "password": os.environ.get("SUBAH_ADMIN_PASSWORD", "SubahDemo@2026")})[1]["data"]["accessToken"]
consumer, rider = otp("+919800000001"), otp("+919000000101")
settings = call("GET", "/admin/settings", admin)[1]["data"]
lockout = settings.get("riderLockout", "23:30")
cutoff_orig = settings.get("orderCutoff", "20:00")
st, cut = call("GET", "/consumer/cutoff", consumer); cut = cut["data"]; tomorrow = cut["tomorrow"]
def route(day): return call("GET", f"/rider/route?day={day}", rider)[1]["data"]
def demand(): return call("GET", f"/admin/demand?date={tomorrow}", admin)[1]["data"]
def has_priya(r): return any("Priya" in (s.get("customerName") or json.dumps(s)) for s in r["stops"])
def units(r): return sum(x.get("totalQuantity", x.get("quantity", 0)) for x in r["loadSummary"])

if not cut["tomorrowLocked"]:
    r0, d0 = route("tomorrow"), demand()
    st, sk = call("POST", "/consumer/skip-day", consumer, {})
    r1, d1 = route("tomorrow"), demand()
    check("1 consumer skips tomorrow before cutoff", st == 200 and sk["data"].get("skippedDate") == tomorrow, f"status {st}")
    check("2 rider route loses that stop", has_priya(r0) and not has_priya(r1) and len(r1["stops"]) == len(r0["stops"]) - 1, f"{len(r0['stops'])} -> {len(r1['stops'])} stops")
    check("3 rider load summary recalculated", units(r1) < units(r0), f"{units(r0)} -> {units(r1)} units")
    check("4 admin demand sheet reduced", d1["totalUnits"] < d0["totalUnits"], f"{d0['totalUnits']} -> {d1['totalUnits']} units")
    call("DELETE", f"/consumer/skip-day/{tomorrow}", consumer)
else:
    print("SKIP 1-4 (server time is after cutoff; tomorrow is locked) -- covered by tests/integration/cutoff-flow.test.ts")
    r0, d0 = route("tomorrow"), demand()
    st, e = call("POST", "/consumer/skip-day", consumer, {})
    eff = (e.get("details") or {}).get("effectiveDate")
    check("5a after cutoff: 409 CUTOFF_PASSED with the next applicable date", st == 409 and e.get("code") == "CUTOFF_PASSED" and eff and eff > tomorrow, f"effectiveDate={eff}")
    st2, ok = call("POST", "/consumer/skip-day", consumer, {"confirmEffectiveDate": eff})
    check("5b applied only after confirmation, to that date", st2 == 200 and ok["data"].get("skippedDate") == eff)
    r1, d1 = route("tomorrow"), demand()
    check("5c locked tomorrow unchanged on rider route and demand sheet", len(r1["stops"]) == len(r0["stops"]) and d1["totalUnits"] == d0["totalUnits"] and d1["locked"], f"{len(r1['stops'])} stops, {d1['totalUnits']} units, locked={d1['locked']}")
    call("DELETE", f"/consumer/skip-day/{eff}", consumer)

# 6: offline delivered + later sync (shift token anchors time to the server)
today = route("today"); stop = next(s for s in today["stops"] if s["status"] in ("SCHEDULED", "OUT_FOR_DELIVERY"))
now = datetime.now(timezone.utc)
shift = call("POST", "/rider/shift/start", rider, {"deviceTime": now.isoformat()})[1]["data"]
action = {"deliveryId": stop["deliveryId"] if "deliveryId" in stop else stop["id"], "action": "DELIVERED", "clientMutationId": str(uuid.uuid4()),
          "deviceRecordedAt": (now + timedelta(seconds=30)).isoformat(),
          "proof": {"clientProofId": str(uuid.uuid4()), "capturedAt": now.isoformat(), "latitude": 28.61, "longitude": 77.21}}
st, sy = call("POST", "/rider/sync", rider, {"deviceId": "e2e-device", "shiftToken": shift["token"], "actions": [action]})
res = sy["data"]["results"][0] if st == 200 else {}
st, again = call("POST", "/rider/sync", rider, {"deviceId": "e2e-device", "shiftToken": shift["token"], "actions": [action]})
check("6 offline Delivered synced later is applied; replay is a duplicate", res.get("status") == "APPLIED" and again["data"]["results"][0]["status"] == "DUPLICATE", res.get("status"))

# 7 + 8: move the lockout into the past, so the server must close the window and not charge open stops.
cust = call("GET", "/admin/customers", admin)[1]["data"]
cust = cust if isinstance(cust, list) else cust.get("customers", cust.get("items"))
balances0 = {c["id"]: c.get("walletBalance", (c.get("wallet") or {}).get("balance")) for c in cust}
st, _ = call("PUT", "/admin/settings", admin, {"orderCutoff": cutoff_orig, "riderLockout": "07:00"}); assert st == 200, _
open_stop = next(s for s in today["stops"] if s is not stop)
st, lk = call("POST", "/rider/deliveries/status", rider, {"deliveryId": open_stop.get("deliveryId", open_stop.get("id")), "action": "DELIVERED", "clientMutationId": str(uuid.uuid4()),
          "proof": {"clientProofId": str(uuid.uuid4()), "capturedAt": now.isoformat(), "latitude": 28.61, "longitude": 77.21}})
check("7 lockout enforced server-side (online mark rejected)", st == 409 and lk.get("code") == "LOCKOUT", f"{st} {lk.get('code')}")
dl = call("GET", "/admin/deliveries", admin)[1]["data"]
missed = [d for d in dl["deliveries"] if d.get("failureReason") == "MISSED_DELIVERY_WINDOW"]
cust2 = call("GET", "/admin/customers", admin)[1]["data"]; cust2 = cust2 if isinstance(cust2, list) else cust2.get("customers", cust2.get("items"))
balances1 = {c["id"]: c.get("walletBalance", (c.get("wallet") or {}).get("balance")) for c in cust2}
check("8 open stops -> MISSED_DELIVERY_WINDOW, wallets not charged", len(missed) > 0 and balances0 == balances1, f"{len(missed)} missed, balances unchanged={balances0 == balances1}")
call("PUT", "/admin/settings", admin, {"orderCutoff": cutoff_orig, "riderLockout": lockout})

st, pc = call("GET", "/payments/config", consumer)
if pc["data"].get("enabled"):
    st2, po = call("POST", "/payments/orders", consumer, {"amount": 2000})
    key = pc["data"].get("keyId") or ""
    check("9 Razorpay configured: test key only, order created by the server, no secret exposed",
          key.startswith("rzp_test_") and st2 in (200, 201) and "secret" not in json.dumps(pc).lower(), f"order status {st2}")
    print("     -> complete the checkout in the app (test card 4111 1111 1111 1111) to verify the wallet credit")
else:
    st2, po = call("POST", "/payments/orders", consumer, {"amount": 1000})
    check("9 Razorpay: not configured here -> order creation refused cleanly, no secret exposed", po.get("code") == "PAYMENTS_NOT_CONFIGURED" and "secret" not in json.dumps(pc).lower(), json.dumps(pc["data"]))
sys.exit(1 if check.failed else 0)
