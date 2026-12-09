import json, urllib.request, urllib.error, os
B = os.environ.get("API", "http://localhost:5001/api")
def call(method, path, token=None, body=None, raw=None, headers=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    h = {"content-type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {}), **(headers or {})}
    req = urllib.request.Request(B + path, method=method, data=data, headers=h)
    try:
        with urllib.request.urlopen(req) as r:
            t = r.read(); ct = r.headers.get("content-type", "")
            return r.status, (json.loads(t) if "json" in ct else t)
    except urllib.error.HTTPError as e:
        t = e.read()
        try: return e.code, json.loads(t)
        except Exception: return e.code, t
def otp_login(phone):
    call("POST", "/auth/request-otp", body={"phone": phone})
    return call("POST", "/auth/verify-otp", body={"phone": phone, "otp": "123456"})[1]["data"]
def admin_login():
    return call("POST", "/auth/admin/login", body={"email": "admin@subah.test", "password": os.environ.get("SUBAH_ADMIN_PASSWORD", "SubahDemo@2026")})[1]["data"]
