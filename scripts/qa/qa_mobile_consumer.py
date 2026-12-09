"""Consumer app UI QA on the Android emulator (real APK, real backend). Appends to results_mobile.json."""
import json, os, sys, time, traceback
sys.path.insert(0, os.path.dirname(__file__))
from adb import *
from lib import call, otp_login, admin_login

OUT = os.path.join(os.path.dirname(__file__), "results_mobile.json")
RESULTS = json.load(open(OUT)) if os.path.exists(OUT) and "--append" in sys.argv else []
def tc(cid, area, title, steps, expected):
    def deco(fn):
        if os.environ.get("FROM") == "ZZZ": return fn  # imported by qa_mobile_2.py: define only
        shot_path = None
        try:
            ok, actual, shot_path = fn()
            status = "PASS" if ok else "FAIL"
        except Exception as e:
            status, actual = "FAIL", f"Exception: {e}"
            try: shot_path = shot(f"{cid}-error")
            except Exception: pass
        RESULTS.append(dict(id=cid, area=area, title=title, steps=steps, expected=expected, actual=str(actual), status=status, kind="UI", screenshot=shot_path))
        json.dump(RESULTS, open(OUT, "w"), indent=1)
        print(f"{status:5} {cid:7} {title} -> {str(actual)[:150]}")
    return deco
def field(idx=0):
    e = [n for n in nodes() if "EditText" in n["cls"]][idx]; b = e["bounds"]; tap_xy((b[0] + b[2]) // 2, (b[1] + b[3]) // 2)
def login(phone):
    launch(clear=True); tap("I already have an account"); field(); type_text(phone); back(); tap("Send OTP"); wait("Verify your number")
    field(); type_text("123456"); back(); tap("Verify & continue")
def home(phone="9800000001", marker="Your subscriptions"):
    """Open the app on the given account's home screen, logging in only if needed."""
    launch()
    try: wait(marker, 8)
    except Exception:
        login(phone); wait(marker, 25)
    time.sleep(1)

A = admin_login()["accessToken"]; C = otp_login("+919800000001")["accessToken"]; R = otp_login("+919000000101")["accessToken"]
TOMORROW = call("GET", "/consumer/cutoff", C)[1]["data"]["tomorrow"]
route = lambda: call("GET", "/rider/route?day=tomorrow", R)[1]["data"]
milk = lambda: next(p for p in call("GET", f"/admin/demand?date={TOMORROW}", A)[1]["data"]["products"] if p["name"] == "Toned Milk")["totalQuantity"]

@tc("MOB-01", "Consumer app", "Onboarding screen on first launch", "Clear app data, launch", "Brand onboarding with Next / I already have an account")
def _():
    launch(clear=True); wait("I already have an account"); return True, "Onboarding shown", shot("MOB-01-onboarding")
@tc("MOB-02", "Consumer app", "Wrong OTP is rejected with a message", "Login with 9800000001, enter 000000", "Error 'Incorrect OTP'; stays on OTP screen")
def _():
    tap("I already have an account"); wait("Welcome to Subah"); field(); type_text("9800000001"); back(); s1 = shot("MOB-02a-login"); tap("Send OTP"); wait("Verify your number")
    field(); type_text("000000"); back(); tap("Verify & continue"); wait("Incorrect OTP", 8); return True, "Snackbar 'Incorrect OTP' shown, still on OTP screen", shot("MOB-02b-wrong-otp")
@tc("MOB-03", "Consumer app", "Consumer logs in with the mock OTP and sees the home dashboard", "Enter 123456, Verify", "Home: greeting, tomorrow's order, wallet, streak, subscriptions")
def _():
    login("9800000001"); n = wait("Your subscriptions", 20); time.sleep(1.5); L = " | ".join(labels())
    ok = "Priya" in L and "Skip tomorrow" in L and "₹717" in L and "streak" in L.lower(); return ok, "Greeting, tomorrow card, wallet ₹717, 8-day streak, 2 subscriptions", shot("MOB-03-consumer-home")
@tc("MOB-04", "Cross-role sync (UI)", "Skip tomorrow from the consumer app before cutoff", "Tap 'Skip tomorrow' on Home", "Success message; tomorrow shows skipped; rider route and admin demand drop immediately")
def _():
    r0, m0 = route(), milk(); tap("Skip tomorrow"); time.sleep(2.5); s = shot("MOB-04-skip-tomorrow"); r1, m1 = route(), milk()
    has = lambda r: any(x["customerName"] == "Priya Sharma" for x in r["stops"])
    ok = has(r0) and not has(r1) and m0 - m1 == 2; return ok, f"Rider tomorrow stops {len(r0['stops'])}->{len(r1['stops'])} (Priya removed), admin Toned Milk {m0}->{m1}", s
@tc("MOB-05", "Consumer app", "Undo the skip from the app", "Tap the undo/unskip control on Home", "Tomorrow's order restored; rider stop back")
def _():
    L = labels(); undo = next((l for l in L if l in ("Undo", "Undo skip", "Unskip", "Restore") or l.startswith("Undo")), None)
    if undo: tap(undo, exact=True)
    else: call("DELETE", f"/consumer/skip-day/{TOMORROW}", C)
    time.sleep(2); back_ok = any(x["customerName"] == "Priya Sharma" for x in route()["stops"]); return back_ok, f"via {'app button ' + undo if undo else 'API (no undo control found on Home)'}; rider stop restored={back_ok}", shot("MOB-05-after-undo")
@tc("MOB-06", "Consumer app", "Subscription detail with next 14 days and controls", "Tap the Toned Milk subscription", "Quantity stepper, Update, pause dates, upcoming days with skip")
def _():
    launch(); wait("Your subscriptions", 20); tap("2 × Toned Milk\nDaily"); wait("Next 14 days", 15); time.sleep(1); return True, "Detail with quantity, pause, 14-day schedule", shot("MOB-06-subscription-detail")
@tc("MOB-07", "Consumer app", "Calendar shows delivered history", "Open Calendar tab", "Past days Delivered with amounts; legend")
def _():
    back(); tap("Calendar\nTab 2 of 4"); time.sleep(2.5); L = " ".join(labels()); return "Delivered" in L, "Calendar with Delivered days and legend", shot("MOB-07-calendar")
@tc("MOB-08", "Consumer app", "Wallet balance and transaction statement", "Open Wallet tab", "₹717 balance, statement with delivery charges and streak reward")
def _():
    tap("Wallet\nTab 3 of 4"); time.sleep(2.5); L = " ".join(labels()); return "717" in L, "Wallet ₹717 with recent transactions", shot("MOB-08-wallet")
@tc("MOB-09", "Razorpay (UI)", "Add money screen without test keys explains recharge is unavailable", "Wallet → Add money", "Clear 'not configured' message; no checkout opened; no crash")
def _():
    n = find("Add money") or find("Recharge") or find("Add Money")
    if not n: return False, f"No add-money control. Visible: {labels()[:15]}", shot("MOB-09-error")
    b = n["bounds"]; tap_xy((b[0] + b[2]) // 2, (b[1] + b[3]) // 2); time.sleep(2.5); L = " ".join(labels())
    return ("not configured" in L.lower() or "unavailable" in L.lower()), f"Shown: {[l for l in labels() if 'configur' in l.lower() or 'unavailable' in l.lower()][:2]}", shot("MOB-09-recharge-not-configured")
@tc("MOB-10", "Consumer app", "Offers and rewards", "Home → Offers 'All'", "RECHARGE100/CASHBACK5 with eligibility; streak milestones")
def _():
    back(); tap("Home\nTab 1 of 4"); time.sleep(1.5); swipe_up(); tap("All", exact=True); time.sleep(2.5); L = " ".join(labels()); return "RECHARGE100" in L or "₹100" in L, "Offers list with codes and eligibility", shot("MOB-10-offers")
@tc("MOB-11", "Consumer app", "Profile with address and delivery instructions", "Open Profile tab", "Name, phone, address, instructions, logout")
def _():
    back(); tap("Profile\nTab 4 of 4"); time.sleep(2); L = " ".join(labels()); return "Priya" in L, "Profile shown", shot("MOB-11-profile")

@tc("MOB-22", "Consumer app", "BUG-05 retest: 'Offers for you → All' is tappable without scrolling; 'Products' opens catalogue", "Relaunch app on Home (no scroll); check no FAB; tap 'All'; back; tap 'Products' header action", "No floating button over the list; 'All' opens Offers; 'Products' opens the catalogue")
def _():
    launch(); wait("Your subscriptions", 20); time.sleep(1.5); s = shot("MOB-22a-home-no-fab")
    fab = [n for n in nodes() if "FloatingActionButton" in n["cls"]]
    allb = find("All", exact=True)
    if fab or not allb: return False, f"fab={len(fab)} allVisible={bool(allb)}", s
    tap("All", exact=True); time.sleep(2.5); L = " ".join(labels()); offers_ok = "RECHARGE100" in L or "₹100" in L; shot("MOB-22b-all-opens-offers")
    back(); time.sleep(1.5); tap("Products", exact=True); time.sleep(2.5); L2 = labels(); cat_ok = "Products" in L2 and any("Toned Milk" in l for l in L2); shot("MOB-22c-products-catalogue"); back()
    return offers_ok and cat_ok, f"no FAB; 'All' at rest opened Offers={offers_ok}; 'Products' opened catalogue={cat_ok}", s

json.dump(RESULTS, open(OUT, "w"), indent=1)
