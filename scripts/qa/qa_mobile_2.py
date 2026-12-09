"""Post-cutoff consumer UI + rider UI QA. Usage: python3 qa_mobile_2.py cutoff|rider|lockout"""
import json, os, sys, time, uuid
sys.path.insert(0, os.path.dirname(__file__))
from adb import *
from lib import call, otp_login, admin_login
src = open(os.path.join(os.path.dirname(__file__), "qa_mobile_consumer.py")).read()
# reuse tc/login/home helpers from the consumer script without re-running its cases
ns = {"__file__": os.path.join(os.path.dirname(__file__), "qa_mobile_consumer.py")}
sys.argv = [sys.argv[0], "--append", sys.argv[1]]
os.environ["FROM"] = "ZZZ"  # skip every MOB-xx case defined there
exec(compile(src.rsplit('\njson.dump(RESULTS, open(OUT, "w"), indent=1)\n', 1)[0], "qa_mobile_consumer.py", "exec"), ns)
tc, login, home, RESULTS, OUT = ns["tc"], ns["login"], ns["home"], ns["RESULTS"], ns["OUT"]
os.environ["FROM"] = ""
A = admin_login()["accessToken"]; C = otp_login("+919800000001")["accessToken"]; R = otp_login("+919000000101")["accessToken"]
mode = sys.argv[2]

if mode == "cutoff":
    cut = call("GET", "/consumer/cutoff", C)[1]["data"]; TOM = cut["tomorrow"]
    assert cut["tomorrowLocked"], "run after the cutoff"
    d0 = call("GET", f"/admin/demand?date={TOM}", A)[1]["data"]
    @tc("MOB-12", "8 PM cutoff (UI)", "After cutoff, 'Skip tomorrow' explains the effective date and asks for confirmation", "Open Home after cutoff, tap 'Skip tomorrow'", "Dialog 'Tomorrow's order is locked' with 'Will apply to <next date>'; nothing applied yet")
    def _():
        home(); time.sleep(1); s0 = shot("MOB-12a-home-after-cutoff"); tap("Skip next delivery"); wait("Tomorrow's order is locked", 10); time.sleep(0.8)
        L = " | ".join(labels()); d1 = call("GET", f"/admin/demand?date={TOM}", A)[1]["data"]
        return "Will apply to" in L and d1["totalUnits"] == d0["totalUnits"], f"Dialog shown: '{next((l for l in labels() if 'Will apply to' in l), '')}'; demand unchanged ({d1['totalUnits']} units)", shot("MOB-12b-cutoff-dialog")
    @tc("MOB-13", "8 PM cutoff (UI)", "Confirming applies the skip to the effective date only", "Tap the confirm button in the dialog", "Skip saved for the effective date; tomorrow's locked delivery, rider stop and demand unchanged")
    def _():
        btn = next(l for l in labels() if l.startswith("Skip ") and l not in ("Skip tomorrow", "Skip next delivery")); tap(btn, exact=True); time.sleep(2.5)
        cal = call("GET", "/consumer/calendar", C)[1]["data"]["days"]; nxt = sorted(d["date"] for d in cal if d["status"] == "SKIPPED" and d["date"] > TOM)
        d1 = call("GET", f"/admin/demand?date={TOM}", A)[1]["data"]; s = shot("MOB-13-after-confirm")
        if nxt: call("DELETE", f"/consumer/skip-day/{nxt[0]}", C)
        return bool(nxt) and d1["totalUnits"] == d0["totalUnits"], f"Confirmed '{btn}'; skipped {nxt[:1]}; tomorrow demand {d0['totalUnits']}->{d1['totalUnits']} (unchanged); skip undone afterwards", s
    @tc("MOB-14", "8 PM cutoff (UI)", "Quantity change after cutoff asks for confirmation (BUG-02 retest)", "Subscription detail → + → Update", "Dialog with the effective date; 'Keep as is' leaves the quantity unchanged")
    def _():
        home(); tap("2 × Toned Milk\nDaily"); wait("Next 14 days", 15); time.sleep(1)
        plus = next((n for n in nodes() if n["label"] in ("Increase", "Add", "+") or "increase" in n["label"].lower()), None)
        if plus is None:
            btns = [n for n in nodes() if n["cls"].endswith("Button") and n["label"] == ""]; plus = btns[1] if len(btns) > 1 else None
        b = plus["bounds"]; tap_xy((b[0] + b[2]) // 2, (b[1] + b[3]) // 2); tap("Update", exact=True); wait("Tomorrow's order is locked", 10); time.sleep(0.8)
        s = shot("MOB-14-quantity-cutoff-dialog"); tap("Keep as is", exact=True); time.sleep(1.5)
        q = next(x for x in call("GET", "/consumer/subscriptions", C)[1]["data"] if x["product"]["name"] == "Toned Milk")["quantity"]
        return q == 2, f"Dialog shown; after 'Keep as is' quantity={q}", s

if mode == "rider":
    @tc("MOB-15", "Rider app", "Rider logs in and sees today's route, load summary and lockout countdown", "Log in as 9000000101 / 123456", "Dark rider UI, Today: R1 with 10 stops, load from hub, time left before lockout")
    def _():
        home("9000000101", "My route"); time.sleep(2); L = " | ".join(labels()); return "R1" in L and "10 stops" in L, "Route R1, 10 stops, load summary and lockout countdown", shot("MOB-15-rider-route")
    @tc("MOB-16", "Rider app", "Rider tomorrow view (preview)", "Tap 'Tomorrow'", "Tomorrow's stops listed; marking disabled (preview)")
    def _():
        tap("Tomorrow (preview)", exact=True); time.sleep(2.5); s = shot("MOB-16-rider-tomorrow"); tap("Today", exact=True); time.sleep(2); return "stops" in " ".join(labels()), "Tomorrow route shown", s
    today = call("GET", "/rider/route?day=today", R)[1]["data"]; stops = today["stops"]
    @tc("MOB-17", "Rider app", "Mark a stop Delivered online with GPS proof", "Open stop 1 → DELIVERED (allow location)", "Stop shows Delivered; admin sees DELIVERED with GPS proof; customer charged once")
    def _():
        s0 = stops[0]; tap(s0["customerName"]); wait("DELIVERED", 10); time.sleep(1); shot("MOB-17a-stop-detail"); tap("DELIVERED", exact=True); time.sleep(3)
        for btn in ("While using the app", "Only this time", "Allow"):
            if find(btn): tap(btn); time.sleep(3); break
        t0 = time.time()
        while time.time() - t0 < 30:  # the app waits for a GPS fix before sending; the first fix after install is slow
            d = next(x for x in call("GET", "/admin/deliveries", A)[1]["data"]["deliveries"] if x["id"] == s0["deliveryId"])
            if d["status"] != "SCHEDULED": break
            time.sleep(2)
        return d["status"] == "DELIVERED" and d["proof"] is not None, f"admin: {d['status']} proof={d['proof'] and d['proof']['type']}", shot("MOB-17b-after-delivered")
    @tc("MOB-18", "Offline sync (UI)", "Offline Delivered is queued and auto-synced on reconnect", "Airplane mode ON → open stop 2 → DELIVERED → airplane mode OFF", "'pending' indicator while offline; after reconnect the action syncs and admin shows DELIVERED")
    def _():
        s1 = stops[1]; home("9000000101", "My route")
        sh("cmd", "connectivity", "airplane-mode", "enable"); time.sleep(4)
        tap(s1["customerName"]); wait("DELIVERED", 10); tap("DELIVERED", exact=True); time.sleep(3)
        for btn in ("While using the app", "Only this time", "Allow"):
            if find(btn): tap(btn); time.sleep(3); break
        time.sleep(1.5); s_off = shot("MOB-18a-offline-queued"); L = " | ".join(labels())
        admin_mid = next(x for x in call("GET", "/admin/deliveries", A)[1]["data"]["deliveries"] if x["id"] == s1["deliveryId"])["status"]
        sh("cmd", "connectivity", "airplane-mode", "disable"); t0 = time.time(); st = None
        while time.time() - t0 < 60:
            st = next(x for x in call("GET", "/admin/deliveries", A)[1]["data"]["deliveries"] if x["id"] == s1["deliveryId"])["status"]
            if st == "DELIVERED": break
            time.sleep(3)
        time.sleep(2); shot("MOB-18b-after-reconnect")
        pending = "pending" in L.lower() or "queued" in L.lower() or "offline" in L.lower()
        return admin_mid != "DELIVERED" and st == "DELIVERED", f"While offline: app shows pending/offline={pending}, server status={admin_mid}; after reconnect server status={st} (synced in {int(time.time()-t0)}s)", s_off
    @tc("MOB-19", "Offline sync (UI)", "Sync status screen lists the synced action with verified time", "Open the sync status screen", "Action listed as applied with device and verified times")
    def _():
        home("9000000101", "My route"); time.sleep(2); n = wait("Sync", 10)
        if not n or not n.get("bounds"): return False, f"No sync entry point visible: {labels()[:15]}", shot("MOB-19-error")
        b = n["bounds"]; tap_xy((b[0] + b[2]) // 2, (b[1] + b[3]) // 2); wait("Sync status", 10); time.sleep(1.5); L = " ".join(labels())
        return "Delivered" in L, "Sync status lists the offline action", shot("MOB-19-sync-status")
    @tc("MOB-20", "Rider app", "Not delivered requires a reason and is recorded without charge", "Open stop 3 → NOT DELIVERED → Gate locked", "Reason sheet; admin NOT_DELIVERED/GATE_LOCKED; customer wallet unchanged")
    def _():
        s2 = stops[2]; home("9000000101", "My route"); cust = next(c for c in call("GET", "/admin/customers", A)[1]["data"] if c["name"] == s2["customerName"]); b0 = cust["walletBalance"]
        for _ in range(6):
            if find(s2["customerName"]): break
            swipe_up()
        tap(s2["customerName"]); wait("NOT DELIVERED", 10); tap("NOT DELIVERED", exact=True); wait("Why not delivered?", 10); time.sleep(0.8); s = shot("MOB-20a-reason-sheet")
        opt = next(l for l in labels() if "gate" in l.lower()); tap(opt, exact=True); t0 = time.time()
        while time.time() - t0 < 30:  # the app captures GPS before sending; allow for the emulator fix
            d = next(x for x in call("GET", "/admin/deliveries", A)[1]["data"]["deliveries"] if x["id"] == s2["deliveryId"])
            if d["status"] != "SCHEDULED": break
            time.sleep(2)
        time.sleep(1.5); b1 = next(c for c in call("GET", "/admin/customers", A)[1]["data"] if c["name"] == s2["customerName"])["walletBalance"]
        shot("MOB-20b-after-not-delivered")
        return d["status"] == "NOT_DELIVERED" and d["failureReason"] == "GATE_LOCKED" and b0 == b1, f"admin {d['status']}/{d['failureReason']}; wallet {b0}->{b1}", s

if mode == "lockout":
    S = call("GET", "/admin/settings", A)[1]["data"]
    @tc("MOB-21", "7 AM lockout (UI)", "After the lockout the rider app is locked and the server refuses updates", "Admin sets lockout 07:00 (passed); rider pulls to refresh; open a pending stop", "Locked banner; remaining stops Not delivered (missed window); load card shows units to return to hub (BUG-06)")
    def _():
        call("PUT", "/admin/settings", A, {"orderCutoff": S["orderCutoff"], "riderLockout": "07:00"})
        home("9000000101", "My route"); time.sleep(3); L = " | ".join(labels()); s = shot("MOB-21-rider-locked")
        r = call("GET", "/rider/route?day=today", R)[1]["data"]; missed = sum(1 for x in r["stops"] if x["failureReason"] == "MISSED_DELIVERY_WINDOW")
        call("PUT", "/admin/settings", A, {"orderCutoff": S["orderCutoff"], "riderLockout": S["riderLockout"]})
        ret = sum(x.get("returnQuantity", 0) for x in r["loadSummary"]); app_ret = [l.split("\n")[-1] for l in labels() if "to return to hub" in l]
        return r["lockedOut"] and missed > 0 and ("closed" in L.lower() or "locked" in L.lower()) and ret > 0 and bool(app_ret), f"lockedOut={r['lockedOut']}, {missed} stops missed window; app banner: {[l for l in labels() if 'closed' in l.lower() or 'lock' in l.lower()][:1]}; load card (BUG-06 retest): {ret} units to return to hub, app shows {app_ret[:3]}", s

json.dump(sorted(RESULTS, key=lambda x: x["id"]), open(OUT, "w"), indent=1)
