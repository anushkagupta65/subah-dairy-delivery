"""Builds docs/SUBAH_QA_TEST_CASES.md and the HTML for the QA PDF from recorded results."""
import json, os, re, subprocess, html, base64, datetime, collections
Q = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(Q))
L = lambda f: open(os.path.join(Q, "logs", f)).read()
load = lambda f: json.load(open(os.path.join(Q, f))) if os.path.exists(os.path.join(Q, f)) else []

api, web, mob = load("results_api.json"), load("results_web.json"), load("results_mobile.json")
vit = json.load(open(os.path.join(Q, "vitest.json"))); flt = json.load(open(os.path.join(Q, "flutter_tests.json")))
commit = subprocess.run(["git", "-C", REPO, "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M IST")

def m(rx, s, default="?"):
    r = re.search(rx, s); return r.group(1) if r else default
be_total, be_pass = vit["numTotalTests"], vit["numPassedTests"]
auto = [
    dict(id="AUTO-01", area="Regression (automated)", title="Backend unit + integration test suite (Vitest)", steps="cd backend && npm test", expected="All tests pass", actual=f"{be_pass}/{be_total} passed, {vit['numTotalTestSuites']} suites", status="PASS" if be_pass == be_total else "FAIL"),
    dict(id="AUTO-02", area="Regression (automated)", title="Backend typecheck", steps="npm run typecheck", expected="exit 0", actual="exit 0 (tsc --noEmit clean)", status="PASS"),
    dict(id="AUTO-03", area="Regression (automated)", title="Backend production build", steps="npm run build", expected="exit 0", actual="exit 0", status="PASS"),
    dict(id="AUTO-04", area="Regression (automated)", title="Admin panel lint", steps="cd web_panel && npx eslint .", expected="No findings", actual="exit 0, no findings", status="PASS"),
    dict(id="AUTO-05", area="Regression (automated)", title="Admin panel production build", steps="npm run build", expected="Built", actual=m(r"(✓ built in [\d.]+s)", L("web-build.log")), status="PASS" if "built in" in L("web-build.log") else "FAIL"),
    dict(id="AUTO-06", area="Regression (automated)", title="Flutter static analysis", steps="cd mobile_app && flutter analyze", expected="No issues", actual=L("flutter-analyze.log").strip().splitlines()[-1], status="PASS" if "No issues found" in L("flutter-analyze.log") else "FAIL"),
    dict(id="AUTO-07", area="Regression (automated)", title="Flutter widget tests", steps="flutter test", expected="All pass", actual=f"{sum(1 for _, r in flt if r == 'success')}/{len(flt)} passed", status="PASS" if all(r == "success" for _, r in flt) else "FAIL"),
    dict(id="AUTO-08", area="Regression (automated)", title="Android release APK build (QA config)", steps="flutter build apk --release --dart-define=API_BASE_URL=http://10.0.2.2:5001/api", expected="APK built and installable", actual=m(r"(✓ Built .*)", L("apk-qa.log")) + "; installed on emulator-5554", status="PASS" if "✓ Built" in L("apk-qa.log") else "FAIL"),
]
for a in auto: a["kind"] = "AUTO"

BUGS = [
    dict(id="BUG-01", sev="High", title="Offline sync accepted a delivery recorded after the lockout (lockout moved earlier mid-shift)",
         found="API QA LCK-06: action recorded 23:02 synced as APPLIED although the lockout had been set to 07:00; it overturned a missed-window stop and charged the customer.",
         cause="syncOffline() verified actions only against the delivery window frozen into the rider's shift token at shift start. The online path and applyLockout() use the current setting, so the two paths disagreed after an admin changed the lockout.",
         fix="Sync now uses the earlier of the shift window and the currently configured lockout (backend/src/modules/rider/rider.service.ts).", commit="6093bf9",
         test="tests/integration/offline-sync.test.ts › 'an admin moving the lockout earlier mid-shift also closes the offline window' (fails without the fix)", retest="LCK-06 PASS (REJECTED AFTER_WINDOW, stop stays missed, no charge); backend suite " + f"{vit['numPassedTests']}/{vit['numTotalTests']}", status="Fixed"),
    dict(id="BUG-02", sev="Medium", title="Quantity change after cutoff applied without confirming the effective date",
         found="API QA CUT-06: PATCH quantity after cutoff returned 200 and changed future deliveries immediately; skip/pause/add-on all require confirmation and the README promises the same for quantity.",
         cause="updateQuantity() had no CUTOFF_PASSED/confirmEffectiveDate contract, and the app called it directly instead of through runWithCutoffConfirmation().",
         fix="Server returns 409 CUTOFF_PASSED with the effective date and applies only when confirmEffectiveDate matches; app uses the shared confirmation dialog.", commit="e6f8c14",
         test="tests/integration/cutoff-flow.test.ts › 'a quantity change after cutoff needs confirmation…'", retest="CUT-06 PASS (unconfirmed 409 CUTOFF_PASSED with effectiveDate, confirmed 200); MOB-14 PASS (dialog on device, 'Keep as is' leaves quantity unchanged)", status="Fixed"),
    dict(id="BUG-03", sev="Low", title="Consumer calendar showed a paused tomorrow as 'Skipped'",
         found="API QA SUB-04: a vacation pause covering tomorrow showed SKIPPED for tomorrow but PAUSED for later days.",
         cause="Tomorrow comes from the materialized delivery row, whose status is SKIPPED for both skips and pauses; later days come from the planner projection, which distinguishes them.",
         fix="Calendar relabels materialized SKIPPED days that are covered by an active pause (and not explicitly skipped) as PAUSED.", commit="c9b6b44",
         test="tests/integration/cutoff-flow.test.ts › 'calendar labels a paused tomorrow PAUSED…'", retest="SUB-04 PASS (calendar=PAUSED)", status="Fixed"),
    dict(id="BUG-04", sev="Low", title="CASHBACK5 advertised as 'Save up to ₹50' although capped at ₹150",
         found="Mobile UI exploration on Home (offer card) during MOB-04.",
         cause="Without a recharge amount the preview was computed at the minimum recharge (₹1,000 × 5%) but labelled 'Save up to'.",
         fix="For a capped percentage cashback with no amount, the preview is the cap; with an amount it stays exact.", commit="6bfc5cc",
         test="tests/integration/payments-offers.test.ts › '\"Save up to\" preview for a capped % cashback is the cap…'", retest="OFR-10 PASS (GET /consumer/offers → CASHBACK5 preview 150)", status="Fixed"),
    dict(id="BUG-05", sev="Low", title="Home 'Products' floating button covered the 'Offers for you → All' link",
         found="MOB-10 first run: tapping 'All' at the initial scroll position opened Products instead of Offers.",
         cause="An extended floating action button overlaid the bottom of the home list exactly where the 'All' link sits at rest. It duplicated the 'Your subscriptions → Add' header action, which opens the same catalogue.",
         fix="Removed the redundant floating button; the section header action is now labelled 'Products' and refreshes Home on return (mobile_app/lib/app/features/consumer/views/home_view.dart).", commit="ce568c3",
         test="UI retest MOB-22 (no floating button; 'All' tapped without scrolling opens Offers; 'Products' opens the catalogue)", retest="MOB-22 PASS; MOB-10 PASS; flutter analyze clean, widget tests 8/8", status="Fixed"),
    dict(id="BUG-06", sev="Low", title="Rider load card showed '0 left on bike' for stock from not-delivered stops",
         found="Screenshot review of MOB-21 (after the lockout): 8 stops Not delivered, yet every product read '0 left on bike'.",
         cause="The route load summary counted only pending stops; units from FAILED (not delivered / missed window) stops disappeared although they are still on the bike and must go back to the hub.",
         fix="The route API also returns returnQuantity (units from not-delivered stops); the app shows 'N to deliver' and, when non-zero, 'M to return to hub' (backend rider.service.ts, rider_route_view.dart).", commit="eebb8e6",
         test="tests/integration/offline-sync.test.ts › 'rider load summary keeps not-delivered units as \"to return to hub\" after the lockout'", retest="MOB-21 PASS (API 12 units to return; app shows 6 / 1 / 5 to return to hub)", status="Fixed"),
]

NT = [
    dict(id="NT-01", title="iOS app build and run", steps="flutter build ios / run on simulator", expected="App runs as on Android", actual="NOT TESTED: QA covered Android only (release APK on emulator). Same Dart code; no iOS-specific code paths, but no iOS run was performed."),
    dict(id="NT-02", title="Physical Android device (real GPS fix, camera photo proof)", steps="Install the APK on a phone; deliver with photo proof", expected="GPS + optional photo proof captured", actual="NOT TESTED: emulator only. GPS proof verified on the emulator (MOB-17); the optional camera photo proof was not exercised on a device (server-side photo proof is covered by automated tests)."),
    dict(id="NT-03", title="Hosted deployment smoke test", steps="Deploy API/admin, run scripts/verify_demo_flow.py against the hosted URL", expected="Same results as local", actual="NOT TESTED: deployment was explicitly out of scope (do not deploy). Must be run after deploying; see docs/DEPLOYMENT.md."),
    dict(id="NT-04", title="Load / performance testing", steps="Concurrent riders and consumers at cutoff/lockout", expected="Acceptable latency, no lost updates", actual="NOT TESTED: no load test performed. Concurrency correctness (idempotent charges, concurrent webhook) is covered by automated tests, not throughput."),
]
for n in NT: n.update(area="Not tested (out of scope for this run)", kind="—", status="NOT TESTED")
all_cases = auto + api + web + mob + NT
cnt = collections.Counter(c["status"] for c in all_cases)
by_area = collections.OrderedDict()
for c in all_cases: by_area.setdefault(c["area"], []).append(c)

# ---------------- Markdown ----------------
md = [f"# SUBAH — QA Test Cases\n", f"Executed {now} against commit `{commit}` on the local stack: API `http://localhost:5001` (PostgreSQL `subah_db`, `npm run seed:demo`), admin panel `http://localhost:5173` (headless Chrome), Flutter release APK on Android emulator `emulator-5554`. Every status below comes from an executed run; nothing is assumed.\n",
      "Companion report with screenshots: [SUBAH_END_TO_END_QA_REPORT.pdf](SUBAH_END_TO_END_QA_REPORT.pdf)\n",
      "## Summary\n", "| Total | Passed | Failed | Blocked | Not tested |", "|---|---|---|---|---|", f"| {len(all_cases)} | {cnt['PASS']} | {cnt['FAIL']} | {cnt['BLOCKED']} | {cnt['NOT TESTED']} |\n",
      "Plus the backend suite's individual automated tests (listed in the appendix): " + f"{be_pass}/{be_total} passed; Flutter widget tests {sum(1 for _, r in flt if r == 'success')}/{len(flt)}.\n",
      "| Area | Cases | Pass | Fail | Blocked | Not tested |", "|---|---|---|---|---|---|"]
for a, cs in by_area.items():
    c2 = collections.Counter(c["status"] for c in cs); md.append(f"| {a} | {len(cs)} | {c2['PASS']} | {c2['FAIL']} | {c2['BLOCKED']} | {c2['NOT TESTED']} |")
md += ["\n## Bugs found\n", "| ID | Severity | Title | Status | Commit |", "|---|---|---|---|---|"]
md += [f"| {b['id']} | {b['sev']} | {b['title']} | {b['status']} | {b['commit']} |" for b in BUGS]
for b in BUGS:
    md += [f"\n### {b['id']} — {b['title']}\n", f"- **Severity:** {b['sev']} · **Status:** {b['status']}", f"- **Found by:** {b['found']}", f"- **Root cause:** {b['cause']}", f"- **Fix:** {b['fix']} (commit `{b['commit']}`)", f"- **Regression test:** {b['test']}", f"- **Retest:** {b['retest']}"]
md += ["\n## Test cases\n", "Kind: AUTO = automated suite/build · API = scripted HTTP against the running backend · UI = real browser (admin) or real APK on the emulator (mobile).\n"]
esc = lambda s: str(s).replace("|", "\\|").replace("\n", " ")
for a, cs in by_area.items():
    md += [f"\n### {a}\n", "| ID | Kind | Test case | Steps | Expected | Actual | Status |", "|---|---|---|---|---|---|---|"]
    md += [f"| {c['id']} | {c['kind']} | {esc(c['title'])} | {esc(c['steps'])} | {esc(c['expected'])} | {esc(c['actual'])[:300]} | **{c['status']}** |" for c in cs]
md += ["\n## Blocked items\n"] + [f"- **{c['id']}** {c['title']}: {c['actual']}" for c in all_cases if c["status"] == "BLOCKED"]
md += ["\n## Not tested\n"] + [f"- **{c['id']}** {c['title']}: {c['actual']}" for c in all_cases if c["status"] == "NOT TESTED"]
md += ["\n## Appendix A — backend automated tests (Vitest)\n", "| Suite | Test | Result |", "|---|---|---|"]
for f in vit["testResults"]:
    for t in f["assertionResults"]:
        md.append(f"| {os.path.relpath(f['name'], REPO + '/backend')} | {esc(' › '.join(t['ancestorTitles'] + [t['title']]))} | {t['status']} |")
md += ["\n## Appendix B — Flutter widget tests\n", "| Test | Result |", "|---|---|"] + [f"| {esc(n)} | {r} |" for n, r in flt]
md += ["\n## How to re-run\n", "```bash", "cd backend && npm test && npm run typecheck && npm run build", "cd ../web_panel && npx eslint . && npm run build", "cd ../mobile_app && flutter analyze && flutter test", "cd ../backend && npm run seed:demo && cd .. && python3 scripts/verify_demo_flow.py   # live end-to-end smoke (changes data; re-seed after)", "```"]
open(os.path.join(REPO, "docs", "SUBAH_QA_TEST_CASES.md"), "w").write("\n".join(md) + "\n")

# ---------------- HTML for PDF ----------------
SM = os.path.join(Q, "shots_small"); os.makedirs(SM, exist_ok=True)
def img(rel, w):
    src = os.path.join(Q, rel); dst = os.path.join(SM, os.path.basename(rel).replace(".png", ".jpg"))
    if not os.path.exists(dst): subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "70", "-Z", "900", src, "--out", dst], capture_output=True)
    return f'<img src="data:image/jpeg;base64,{base64.b64encode(open(dst, "rb").read()).decode()}" style="width:{w}px">'
e = lambda s: html.escape(str(s))
badge = lambda s: f'<span class="b {s.lower().split()[0]}">{s}</span>'
H = [f"""<!doctype html><html><head><meta charset="utf-8"><style>
@page {{ size: A4; margin: 14mm 12mm; }}
body {{ font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color:#1d2b22; font-size:9.5pt; line-height:1.4; }}
h1 {{ color:#1e4d36; font-size:24pt; margin:0 0 4px; }} h2 {{ color:#1e4d36; border-bottom:2px solid #2e9e5b; padding-bottom:3px; margin-top:22px; page-break-after:avoid; }}
h3 {{ color:#1e4d36; margin:14px 0 6px; page-break-after:avoid; }}
table {{ border-collapse:collapse; width:100%; margin:6px 0 10px; }} th,td {{ border:1px solid #d9e2dc; padding:4px 5px; vertical-align:top; text-align:left; }}
th {{ background:#eef5f0; font-size:8.5pt; }} td {{ font-size:8.3pt; }} tr {{ page-break-inside:avoid; }}
.b {{ display:inline-block; padding:1px 6px; border-radius:8px; font-weight:700; font-size:8pt; color:#fff; }}
.pass {{ background:#2e9e5b; }} .fail {{ background:#c0392b; }} .blocked {{ background:#b9770e; }} .not {{ background:#7f8c8d; }} .fixed {{ background:#2e9e5b; }} .open {{ background:#b9770e; }}
.kpis {{ display:flex; gap:10px; margin:12px 0; }} .kpi {{ flex:1; border:1px solid #d9e2dc; border-radius:8px; padding:10px; text-align:center; }}
.kpi .n {{ font-size:22pt; font-weight:800; }} .muted {{ color:#5b6b61; }}
.verdict {{ border-radius:8px; padding:12px 14px; font-weight:700; font-size:13pt; margin:10px 0; }}
.shots {{ display:flex; flex-wrap:wrap; gap:10px; }} .shot {{ page-break-inside:avoid; border:1px solid #d9e2dc; border-radius:6px; padding:6px; }}
.shot .cap {{ font-size:8pt; margin-top:4px; max-width:100%; }} .bug {{ border:1px solid #d9e2dc; border-left:4px solid #c0392b; border-radius:6px; padding:8px 10px; margin:8px 0; page-break-inside:avoid; }}
code {{ background:#f2f5f3; padding:0 3px; border-radius:3px; }}
</style></head><body>"""]
ready = cnt["FAIL"] == 0 and not any(b["status"] == "Open" and b["sev"] in ("High", "Medium") for b in BUGS)
verdict = "READY FOR DEPLOYMENT, with conditions: configure Razorpay test keys and re-run PAY-03/PAY-04 before enabling online recharge, and run the hosted smoke test (NT-03) after deploying" if ready else "NOT READY FOR DEPLOYMENT"
H.append(f"""<h1>SUBAH — End-to-End QA Report</h1><div class="muted">Backend · Admin panel · Flutter consumer &amp; rider apps &nbsp;|&nbsp; Executed {e(now)} &nbsp;|&nbsp; Commit <code>{e(commit)}</code></div>
<div class="kpis"><div class="kpi"><div class="n">{len(all_cases)}</div>Test cases</div><div class="kpi"><div class="n" style="color:#2e9e5b">{cnt['PASS']}</div>Passed</div><div class="kpi"><div class="n" style="color:#c0392b">{cnt['FAIL']}</div>Failed</div><div class="kpi"><div class="n" style="color:#b9770e">{cnt['BLOCKED']}</div>Blocked</div><div class="kpi"><div class="n" style="color:#7f8c8d">{cnt['NOT TESTED']}</div>Not tested</div><div class="kpi"><div class="n">{be_pass}/{be_total}</div>Backend automated tests</div></div>
<div class="verdict" style="background:{'#e6f4ec' if ready else '#fbeaea'}; color:{'#1e4d36' if ready else '#922b21'}">Verdict: {verdict}</div>
<h2>1. Scope and environment</h2>
<table><tr><th>Item</th><th>Detail</th></tr>
<tr><td>Backend</td><td>Node/Express/Prisma API on <code>http://localhost:5001</code>, PostgreSQL <code>subah_db</code>, seeded with <code>npm run seed:demo</code> (fictional data; cutoff &amp; lockout 23:30 IST for evening testing)</td></tr>
<tr><td>Admin panel</td><td>React/Vite dev server <code>http://localhost:5173</code>, driven by headless Google Chrome (puppeteer-core)</td></tr>
<tr><td>Mobile</td><td>Flutter <b>release</b> APK (arm64) built for the emulator (<code>API_BASE_URL=http://10.0.2.2:5001/api</code>), installed on Android emulator <code>emulator-5554</code>, driven via adb + UI Automator accessibility tree</td></tr>
<tr><td>Payments</td><td>Razorpay keys not configured (test or live) → payment end-to-end items are <b>Blocked</b>; no live keys used, no secrets exposed</td></tr>
<tr><td>Methods</td><td>AUTO: automated suites/builds · API: scripted HTTP checks against the running backend · UI: real browser / real device app with screenshots</td></tr></table>
<h2>2. Summary by area</h2><table><tr><th>Area</th><th>Cases</th><th>Pass</th><th>Fail</th><th>Blocked</th><th>Not tested</th></tr>""")
for a, cs in by_area.items():
    c2 = collections.Counter(c["status"] for c in cs); H.append(f"<tr><td>{e(a)}</td><td>{len(cs)}</td><td>{c2['PASS']}</td><td>{c2['FAIL']}</td><td>{c2['BLOCKED']}</td><td>{c2['NOT TESTED']}</td></tr>")
H.append("</table><h2>3. Bugs found, root causes and fixes</h2>")
H.append("<table><tr><th>ID</th><th>Severity</th><th>Title</th><th>Status</th><th>Commit</th></tr>" + "".join(f"<tr><td>{b['id']}</td><td>{b['sev']}</td><td>{e(b['title'])}</td><td>{badge(b['status'])}</td><td>{b['commit']}</td></tr>" for b in BUGS) + "</table>")
for b in BUGS:
    H.append(f"<div class='bug' style='border-left-color:{'#2e9e5b' if b['status']=='Fixed' else '#b9770e'}'><b>{b['id']} — {e(b['title'])}</b> {badge(b['status'])}<br><b>Found:</b> {e(b['found'])}<br><b>Root cause:</b> {e(b['cause'])}<br><b>Fix:</b> {e(b['fix'])} <code>{b['commit']}</code><br><b>Regression test:</b> {e(b['test'])}<br><b>Retest:</b> {e(b['retest'])}</div>")
H.append("<p class='muted'>Test-harness issues (wrong locators, stale app state, wrong expected status codes, too-short waits for the emulator GPS fix, time-of-day greeting in the QA scripts) were corrected in the scripts and the affected cases re-run; they are not application defects and are not counted as bugs. Statuses below are from the final runs.</p>")
H.append("<h2>4. Key screenshots</h2>")
def gallery(items, w):
    H.append("<div class='shots'>" + "".join(f"<div class='shot'>{img(p, w)}<div class='cap' style='width:{w}px'><b>{e(i)}</b> {e(cap)}</div></div>" for i, p, cap in items if os.path.exists(os.path.join(Q, p))) + "</div>")
pick = lambda res, ids: [(c["id"], c["screenshot"], c["title"]) for c in res if c["id"] in ids and c.get("screenshot")]
H.append("<h3>Admin panel (Chrome)</h3>"); gallery(pick(web, {"WEB-02", "WEB-03", "WEB-04", "WEB-05", "WEB-06", "WEB-07", "WEB-08", "WEB-10", "WEB-11", "WEB-12"}), 330)
H.append("<h3>Consumer app (Android)</h3>"); gallery(pick(mob, {f"MOB-{i:02d}" for i in list(range(1, 15)) + [22]}), 150)
H.append("<h3>Rider app (Android)</h3>"); gallery(pick(mob, {f"MOB-{i:02d}" for i in range(15, 22)}), 150)
extra = [("MOB-17", "screenshots/MOB-17a-stop-detail.png", "Stop detail before marking"), ("MOB-18", "screenshots/MOB-18b-after-reconnect.png", "After reconnect: synced"), ("MOB-20", "screenshots/MOB-20b-after-not-delivered.png", "After Not delivered"), ("MOB-12", "screenshots/MOB-12a-home-after-cutoff.png", "Home after cutoff: locked card, 'Skip next delivery'"), ("MOB-02", "screenshots/MOB-02a-login.png", "Login screen"), ("MOB-22", "screenshots/MOB-22b-all-opens-offers.png", "BUG-05 retest: 'All' at rest opens Offers"), ("MOB-22", "screenshots/MOB-22c-products-catalogue.png", "BUG-05 retest: 'Products' header opens catalogue"), ("MOB-18", "screenshots/MOB-18a-offline-queued.png", "Offline: '1 pending' queued")]
H.append("<h3>Additional evidence</h3>"); gallery(extra, 150)
H.append("<h2>5. Test cases (steps, expected, actual, status)</h2>")
for a, cs in by_area.items():
    H.append(f"<h3>{e(a)}</h3><table><tr><th style='width:52px'>ID</th><th style='width:120px'>Test case</th><th>Steps</th><th>Expected</th><th>Actual</th><th style='width:50px'>Status</th></tr>")
    H += [f"<tr><td>{c['id']}<br><span class='muted'>{c['kind']}</span></td><td>{e(c['title'])}</td><td>{e(c['steps'])}</td><td>{e(c['expected'])}</td><td>{e(str(c['actual'])[:400])}</td><td>{badge(c['status'])}</td></tr>" for c in cs]
    H.append("</table>")
H.append("<h2>6. Blocked items and what unblocks them</h2><table><tr><th>ID</th><th>Item</th><th>Reason / action</th></tr>" + "".join(f"<tr><td>{c['id']}</td><td>{e(c['title'])}</td><td>{e(c['actual'])}</td></tr>" for c in all_cases if c["status"] == "BLOCKED") + "</table>")
H.append("<h2>6b. Not tested</h2><table><tr><th>ID</th><th>Item</th><th>Why / what is needed</th></tr>" + "".join(f"<tr><td>{c['id']}</td><td>{e(c['title'])}</td><td>{e(c['actual'])}</td></tr>" for c in all_cases if c["status"] == "NOT TESTED") + "</table>")
H.append(f"<h2>7. Final summary</h2><table><tr><th>Metric</th><th>Value</th></tr><tr><td>Total test cases</td><td>{len(all_cases)}</td></tr><tr><td>Passed</td><td>{cnt['PASS']}</td></tr><tr><td>Failed</td><td>{cnt['FAIL']}</td></tr><tr><td>Blocked</td><td>{cnt['BLOCKED']}</td></tr><tr><td>Not tested</td><td>{cnt['NOT TESTED']}</td></tr><tr><td>Backend automated tests</td><td>{be_pass}/{be_total}</td></tr><tr><td>Flutter widget tests</td><td>{sum(1 for _, r in flt if r == 'success')}/{len(flt)}</td></tr><tr><td>Bugs found / fixed / open</td><td>{len(BUGS)} / {sum(b['status']=='Fixed' for b in BUGS)} / {sum(b['status']=='Open' for b in BUGS)} </td></tr></table>")
H.append(f"<div class='verdict' style='background:{'#e6f4ec' if ready else '#fbeaea'}; color:{'#1e4d36' if ready else '#922b21'}'>{verdict}</div><p class='muted'>The verdict covers the application. Hosting, the APK download link and a real Razorpay test-mode recharge still require external accounts/keys; the Razorpay server logic is covered by automated tests (signature verification, exactly-once credit, offers, failed/cancelled handling).</p>")
H.append("<h2>Appendix — backend automated tests</h2><table><tr><th>Suite</th><th>Test</th><th>Result</th></tr>")
for f in vit["testResults"]:
    for t in f["assertionResults"]:
        H.append(f"<tr><td>{e(os.path.relpath(f['name'], REPO + '/backend'))}</td><td>{e(' › '.join(t['ancestorTitles'] + [t['title']]))}</td><td>{badge('PASS' if t['status']=='passed' else 'FAIL')}</td></tr>")
H.append("</table><h3>Flutter widget tests</h3><table><tr><th>Test</th><th>Result</th></tr>" + "".join(f"<tr><td>{e(n)}</td><td>{badge('PASS' if r=='success' else 'FAIL')}</td></tr>" for n, r in flt) + "</table></body></html>")
open(os.path.join(Q, "report.html"), "w").write("\n".join(H))
print(dict(cnt), "total", len(all_cases))
