# Deployment

Status: **not yet deployed.** No hosted URL has been verified. Each step below lists the check that proves it worked.

## 1. Backend + PostgreSQL (Render)

1. Push to GitHub. In Render, choose **New → Blueprint** and select this repo. `render.yaml` creates:
   - `subah-db`: managed PostgreSQL.
   - `subah-backend`: a Docker web service with `rootDir: backend`. On start it runs `prisma migrate deploy` and then `node dist/server.js`.
2. Enter the `sync: false` secrets in the dashboard:
   - `CORS_ORIGIN`: the admin panel URL. Comma-separate multiple origins.
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and optionally `RAZORPAY_WEBHOOK_SECRET`. Use **test mode** keys only.
3. Seed once from the service shell: `npx tsx prisma/seed.ts`. For a demo, also set the lockout in Admin → Settings.
4. **Verify:** `curl https://<api>/api/health` returns `"database":"connected"`. Logging in with `+919800000001` / `123456` via `POST /api/auth/request-otp` and `POST /api/auth/verify-otp` returns tokens.

Free Render instances sleep when idle; the first request can take about 50 s. The cutoff/lockout scheduler only runs while the instance is awake. This is safe because both rules are also applied lazily on every read.

Any Docker host works: Railway, Fly or a VM. Provide the same environment variables as `backend/.env.example`.

## 2. Admin panel (Vercel or Netlify)

1. Import the repo, set the root directory to `web_panel`. The framework is Vite; the build is `npm run build` and the output is `dist`.
2. Set the environment variable `VITE_API_BASE_URL=https://<api>/api`.
3. SPA routing is handled by `vercel.json` / `public/_redirects`.
4. Add the panel's URL to the backend's `CORS_ORIGIN` and redeploy.
5. **Verify:** open the URL, then log in with `+919000000001` / `123456`. The dashboard should load real counts.

## 3. Android APK

```bash
cd mobile_app
flutter build apk --release --dart-define=API_BASE_URL=https://<api>/api
# for a smaller download: --split-per-abi  (arm64-v8a covers modern phones)
```

Upload `build/app/outputs/flutter-apk/app-release.apk` to a GitHub Release. The release build is currently signed with the debug key, which is fine for sideloading a demo. Add a keystore before any store release.

**Verify:** install the APK on a physical phone, log in, and open Home. Requests should reach the hosted API (check the Render logs).

## 4. Razorpay webhook (optional)

Razorpay Dashboard (Test Mode) → Webhooks → `https://<api>/api/payments/webhook`, with events `payment.captured` and `payment.failed`, using the same secret as `RAZORPAY_WEBHOOK_SECRET`. The verify call alone is enough to credit the wallet. The webhook is a backstop, and duplicates are no-ops.
