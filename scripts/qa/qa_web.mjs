// Admin panel UI QA with real Chrome (puppeteer-core). Writes results_web.json + screenshots/.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SHOTS = path.join(DIR, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const WEB = 'http://localhost:5173';
const API = 'http://localhost:5001/api';
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, token, body) {
  const r = await fetch(API + p, { method, headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function otp(phone) {
  await api('POST', '/auth/request-otp', null, { phone });
  return (await api('POST', '/auth/verify-otp', null, { phone, otp: '123456' })).body.data.accessToken;
}

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--window-size=1440,900'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

async function shot(name) { const f = path.join(SHOTS, `${name}.png`); await page.screenshot({ path: f }); return `screenshots/${name}.png`; }
async function text() { return page.evaluate(() => document.body.innerText); }
async function waitText(t, timeout = 10000) { await page.waitForFunction((s) => document.body.innerText.includes(s), { timeout }, t); }
async function tc(id, title, steps, expected, fn) {
  let status = 'FAIL', actual = '', screenshot = null;
  try { const r = await fn(); status = r.ok ? 'PASS' : 'FAIL'; actual = r.actual; screenshot = r.shot ?? null; }
  catch (e) { actual = `Exception: ${e.message}`; try { screenshot = await shot(`${id}-error`); } catch {} }
  results.push({ id, area: 'Admin panel (UI)', title, steps, expected, actual: String(actual), status, kind: 'UI', screenshot });
  console.log(status.padEnd(5), id.padEnd(7), title, '->', String(actual).slice(0, 140));
}
const nav = async (route, marker) => { await page.goto(WEB + route, { waitUntil: 'networkidle0' }); if (marker) await waitText(marker); await sleep(400); };

await tc('WEB-01', 'Unauthenticated deep link redirects to login', 'Open /customers in a fresh browser', 'Redirected to /login; sign-in form shown', async () => {
  await page.goto(WEB + '/customers', { waitUntil: 'networkidle0' }); await waitText('Subah Admin');
  return { ok: page.url().endsWith('/login') && (await text()).includes('Sign in'), actual: `url=${page.url()}`, shot: await shot('WEB-01-login') };
});
await tc('WEB-02', 'Wrong password shows an error and does not sign in', 'Enter admin@subah.test / wrong-password, click Sign in', 'Error "Incorrect email or password"; still on /login', async () => {
  await page.type('input[type=email]', 'admin@subah.test'); await page.type('input[type=password]', 'wrong-password');
  await page.click('button[type=submit]'); await waitText('Incorrect email or password');
  return { ok: page.url().endsWith('/login'), actual: 'Error banner shown, still on /login', shot: await shot('WEB-02-wrong-password') };
});
await tc('WEB-03', 'Admin signs in with email and password', 'Enter admin@subah.test / SubahDemo@2026, click Sign in', 'Dashboard loads with live data', async () => {
  await page.$eval('input[type=password]', (el) => { el.value = ''; }); await page.click('input[type=password]', { clickCount: 3 }); await page.keyboard.press('Backspace');
  await page.type('input[type=password]', 'SubahDemo@2026'); await page.click('button[type=submit]');
  await page.waitForFunction(() => !location.pathname.startsWith('/login'), { timeout: 10000 }); await waitText("Today's operations"); await sleep(800);
  return { ok: true, actual: `url=${page.url()}; dashboard "Today's operations" loaded`, shot: await shot('WEB-03-dashboard') };
});

const A = (await api('POST', '/auth/admin/login', null, { email: 'admin@subah.test', password: 'SubahDemo@2026' })).body.data.accessToken;
const C = await otp('+919800000001');
const tomorrow = (await api('GET', '/consumer/cutoff', C)).body.data.tomorrow;
const milkUnits = async () => (await api('GET', `/admin/demand?date=${tomorrow}`, A)).body.data.products.find((p) => p.name === 'Toned Milk').totalQuantity;

let before;
await tc('WEB-04', "Tomorrow's demand sheet shows per-product totals and lock state", 'Open Demand', 'Per-product subscription/add-on/total units; open (not locked) before cutoff', async () => {
  await nav('/demand', 'Toned Milk'); before = await milkUnits(); const t = await text();
  return { ok: t.includes('Toned Milk') && !/Locked at/i.test(t), actual: `Toned Milk total=${before}; sheet open`, shot: await shot('WEB-04-demand-before') };
});
await tc('WEB-05', 'Consumer skip is reflected live in the admin demand sheet', 'Consumer Priya skips tomorrow (API); reload Demand', 'Toned Milk total decreases by 2 on screen', async () => {
  const r = await api('POST', '/consumer/skip-day', C, {}); await nav('/demand', 'Toned Milk'); const after = await milkUnits(); const s = await shot('WEB-05-demand-after-skip');
  await api('DELETE', `/consumer/skip-day/${tomorrow}`, C);
  return { ok: r.status === 200 && before - after === 2, actual: `skip=${r.status}; Toned Milk ${before} -> ${after} (skip undone afterwards)`, shot: s };
});
await tc('WEB-06', "Today's delivery status per route with proof", 'Open Delivery status', 'Counts per route, stop list with status badges', async () => {
  await nav('/deliveries', 'Priya Sharma'); const t = await text(); return { ok: t.includes('R1') && t.includes('R2'), actual: 'Routes R1/R2 with stops listed', shot: await shot('WEB-06-deliveries') };
});
await tc('WEB-07', 'Customer search and detail drawer', 'Open Customers, search "Priya", open the row', 'Only Priya listed; drawer shows wallet, subscriptions, address, ledger', async () => {
  await nav('/customers', 'Priya Sharma'); await page.type('input[placeholder="Search name or phone"]', 'Priya'); await sleep(900);
  const rows = await page.$$eval('tbody tr', (r) => r.length); await shot('WEB-07a-customer-search');
  await page.locator('::-p-text(Priya Sharma)').click(); await waitText('Reason (required, audited)'); await sleep(500);
  return { ok: rows === 1, actual: `rows after search=${rows}; drawer opened`, shot: await shot('WEB-07b-customer-drawer') };
});
await tc('WEB-08', 'Wallet adjustment from the admin UI reaches the consumer wallet', 'In drawer: Credit ₹40, reason "QA UI goodwill credit", Apply', 'Consumer balance +40 and statement shows the reason', async () => {
  const b0 = (await api('GET', '/consumer/wallet', C)).body.data.balance;
  await page.type('input[type=number]', '40'); await page.type('textarea', 'QA UI goodwill credit'); await page.locator('::-p-text(Apply)').click(); await sleep(1500);
  const b1 = (await api('GET', '/consumer/wallet', C)).body.data.balance; const tx = (await api('GET', '/consumer/wallet/transactions?take=1', C)).body.data.items[0];
  const s = await shot('WEB-08-wallet-adjustment');
  await api('POST', `/admin/customers/${(await api('GET', '/admin/customers?search=Priya', A)).body.data[0].id}/wallet-adjustments`, A, { type: 'DEBIT', amount: 40, reason: 'QA revert UI credit', idempotencyKey: crypto.randomUUID() });
  return { ok: b1 - b0 === 40 && tx.description.includes('QA UI goodwill credit'), actual: `consumer wallet ${b0} -> ${b1}; statement: "${tx.description}" (reverted afterwards)`, shot: s };
});
for (const [id, route, marker, title, expected] of [
  ['WEB-09', '/products', 'Toned Milk', 'Product catalogue management', 'All products with price, category and status; edit controls'],
  ['WEB-10', '/riders', 'Ravi Kumar', 'Riders and routes with stops and assignments', 'Ravi (R1) and Suresh (R2), ordered stops, dated assignments'],
  ['WEB-11', '/offers', 'RECHARGE100', 'Offers with usage statistics', 'RECHARGE100, CASHBACK5, MILK7AT1 with redemptions/benefit'],
  ['WEB-12', '/settings', 'Order cutoff', 'Business settings', 'Cutoff, lockout and low-balance threshold editable'],
]) {
  await tc(id, title, `Open ${route}`, expected, async () => { await nav(route, marker); return { ok: (await text()).includes(marker), actual: `${marker} visible`, shot: await shot(`${id}-${route.slice(1)}`) }; });
}
await tc('WEB-13', 'Log out returns to the login page and protects routes', 'Click the Log out button, then open /demand', 'Login page; /demand redirects to /login', async () => {
  await page.click('button[aria-label="Log out"]'); await sleep(800); await page.goto(WEB + '/demand', { waitUntil: 'networkidle0' }); await sleep(400);
  return { ok: page.url().endsWith('/login'), actual: `url=${page.url()}`, shot: await shot('WEB-13-after-logout') };
});
await tc('WEB-14', 'Phone OTP sign-in path still works', 'Click "Sign in with phone OTP instead", phone 9000000001, Send OTP, enter 123456', 'Dashboard', async () => {
  await page.locator('::-p-text(Sign in with phone OTP instead)').click(); await page.type('input[inputmode=tel]', '9000000001'); await page.click('button[type=submit]');
  await page.waitForSelector('input[inputmode=numeric]'); await page.type('input[inputmode=numeric]', '123456'); await shot('WEB-14a-otp');
  await page.click('button[type=submit]'); await page.waitForFunction(() => !location.pathname.startsWith('/login'), { timeout: 10000 }); await sleep(800);
  return { ok: true, actual: `url=${page.url()}`, shot: await shot('WEB-14b-otp-dashboard') };
});
await tc('WEB-15', 'No JavaScript errors during the session', 'Collect page errors and console errors across WEB-01..14', 'Only the expected 401 from the wrong-password attempt', async () => {
  const unexpected = consoleErrors.filter((e) => !/401|Unauthorized/i.test(e));
  return { ok: unexpected.length === 0, actual: unexpected.length ? unexpected.join(' | ').slice(0, 300) : `${consoleErrors.length} console error(s), all the expected 401` };
});

fs.writeFileSync(path.join(DIR, 'results_web.json'), JSON.stringify(results, null, 1));
await browser.close();
const c = results.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {});
console.log(c);
