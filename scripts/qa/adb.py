import subprocess, re, time, os, xml.etree.ElementTree as ET
DEV = ["adb", "-s", "emulator-5554"]
SHOTS = os.path.join(os.path.dirname(__file__), "screenshots")
def sh(*a, check=True): return subprocess.run(DEV + ["shell", *a], capture_output=True, text=True, check=check).stdout
def nodes():
    for _ in range(3):
        sh("uiautomator", "dump", "/sdcard/ui.xml", check=False)
        x = subprocess.run(DEV + ["exec-out", "cat", "/sdcard/ui.xml"], capture_output=True, text=True).stdout
        if x.strip().startswith("<?xml"): break
        time.sleep(1)
    out = []
    for n in ET.fromstring(x).iter("node"):
        label = (n.get("content-desc") or "") + ("\n" + n.get("text") if n.get("text") else "")
        b = list(map(int, re.findall(r"\d+", n.get("bounds"))))
        out.append(dict(label=label.strip(), cls=n.get("class"), bounds=b, clickable=n.get("clickable") == "true", focused=n.get("focused") == "true"))
    return out
def labels(): return [n["label"] for n in nodes() if n["label"]]
def find(text, exact=False, idx=0):
    m = [n for n in nodes() if (n["label"] == text if exact else text in n["label"])]
    return m[idx] if len(m) > idx else None
def wait(text, timeout=15, exact=False):
    t0 = time.time()
    while time.time() - t0 < timeout:
        n = find(text, exact)
        if n: return n
        time.sleep(0.7)
    raise TimeoutError(f"'{text}' not on screen. Visible: {labels()[:25]}")
def tap_xy(x, y): sh("input", "tap", str(x), str(y)); time.sleep(0.8)
def tap(text, exact=False, idx=0, timeout=15):
    if idx == 0: wait(text, timeout, exact)
    n = find(text, exact, idx); b = n["bounds"]; tap_xy((b[0] + b[2]) // 2, (b[1] + b[3]) // 2); return n
def type_text(t): sh("input", "text", t.replace(" ", "%s")); time.sleep(0.5)
def key(k): sh("input", "keyevent", k); time.sleep(0.5)
def back(): key("KEYCODE_BACK")
def swipe_up(): sh("input", "swipe", "540", "1700", "540", "700", "350"); time.sleep(0.8)
def shot(name):
    os.makedirs(SHOTS, exist_ok=True); p = os.path.join(SHOTS, f"{name}.png")
    with open(p, "wb") as f: f.write(subprocess.run(DEV + ["exec-out", "screencap", "-p"], capture_output=True).stdout)
    return f"screenshots/{name}.png"
def launch(clear=False):
    if clear: sh("pm", "clear", "com.subah.app", check=False)
    sh("am", "force-stop", "com.subah.app"); sh("monkey", "-p", "com.subah.app", "-c", "android.intent.category.LAUNCHER", "1", check=False); time.sleep(3)
