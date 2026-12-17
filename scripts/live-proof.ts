/* Live proof at phone width: signs in on the deployed build, walks every screen,
   then takes one box out through the gate and shows the storage clock stopping
   and the invoice it produces. */
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const WIDTH = Number(process.argv[3] || 390);
const OUT = '/tmp/live';
mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

const problems: string[] = [];
const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
page.on('pageerror', (e) => problems.push('pageerror: ' + String(e).slice(0, 160)));
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 160)); });
page.on('response', (r) => { if (r.status() >= 500) problems.push('http ' + r.status() + ' ' + r.url().slice(0, 100)); });

const shot = async (name: string, full = true) => {
  await new Promise((r) => setTimeout(r, 450));
  await page.screenshot({ path: OUT + '/' + name + '.png', fullPage: full });
  await page.screenshot({ path: OUT + '/top-' + name + '.png' });
};

await page.goto(base + '/login', { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForSelector('input[type="email"]', { timeout: 20000 });
await page.type('input[type="email"]', 'manager@yard.demo');
await page.type('input[type="password"]', 'yard2026');
await shot('01-login');
await page.evaluate(() => { const f = document.querySelector('form'); if (f instanceof HTMLFormElement) f.requestSubmit(); });
await page.waitForFunction(() => !location.pathname.includes('/login'), { timeout: 30000 });
await page.waitForNetworkIdle({ idleTime: 500, timeout: 20000 }).catch(() => undefined);

const ids = await page.evaluate(async () => {
  const boxes = await fetch('/api/containers?pageSize=50').then((r) => r.json());
  const vessels = await fetch('/api/vessels').then((r) => r.json());
  const inYard = boxes.containers.filter((c: { status: string }) => c.status === 'in_yard');
  return { box: inYard[0]?.id ?? boxes.containers[0].id, number: inYard[0]?.number ?? '', vessel: vessels.vessels[0]?.id ?? '' };
});

const walk: Array<[string, string]> = [
  ['02-dashboard', '/dashboard'],
  ['03-containers', '/containers'],
  ['04-container', '/containers/' + ids.box],
  ['05-yard', '/yard'],
  ['06-gate', '/gate'],
  ['07-vessels', '/vessels'],
  ['08-vessel', '/vessels/' + ids.vessel],
  ['09-people', '/people'],
  ['09b-warehouses', '/warehouses'],
  ['10-reports', '/reports'],
  ['11-import', '/import'],
  ['12-audit', '/audit'],
  ['13-settings', '/settings'],
  ['14-invoice-before', '/invoice/' + ids.box]
];

for (const [name, route] of walk) {
  await page.goto(base + route, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForNetworkIdle({ idleTime: 400, timeout: 15000 }).catch(() => undefined);
  const bad = await page.evaluate(() => (document.querySelector('.pg-state-error') ? 'error state' : ''));
  if (bad) problems.push(name + ': ' + bad);
  await shot(name);
}

// ---- the round trip: the box leaves through the gate ----
await page.goto(base + '/gate', { waitUntil: 'networkidle2' });
await page.waitForSelector('.pg-row-btn', { timeout: 20000 });
const picked = await page.evaluate((number: string) => {
  const rows = Array.from(document.querySelectorAll('.pg-row-btn'));
  const row = rows.find((r) => (r.textContent || '').includes(number)) ?? rows[0];
  (row as HTMLButtonElement).click();
  return row ? (row.textContent || '').slice(0, 40) : '';
}, ids.number);
await page.waitForSelector('form.pg-form', { timeout: 15000 });
await page.type('input.pg-input:not([type=search])', 'ناقل: شركة النيل للتجارة');
await shot('15-gate-form', false);
await page.evaluate(() => { const f = document.querySelector('form.pg-form'); if (f instanceof HTMLFormElement) f.requestSubmit(); });
await page.waitForSelector('.pg-callout', { timeout: 20000 });
await shot('16-gate-done');

const after = await page.evaluate(async (id: string) => {
  const r = await fetch('/api/containers/' + id).then((res) => res.json());
  const audit = await fetch('/api/audit?limit=10').then((res) => res.json());
  return {
    status: r.container.status,
    gateOutAt: r.container.gateOutAt,
    running: r.container.charge.running,
    amount: r.container.invoice.total,
    invoiceNo: r.container.invoice.no,
    moves: r.container.moves.map((m: { kind: string; staffName: { ar: string } }) => m.kind + ':' + m.staffName.ar),
    lastAudit: audit.entries.slice(0, 3).map((e: { action: string; subject: string }) => e.action + ' ' + e.subject)
  };
}, ids.box);

await page.goto(base + '/invoice/' + ids.box, { waitUntil: 'networkidle2' });
await shot('17-invoice-after');

const anon = await browser.createBrowserContext();
const anonPage = await anon.newPage();
await anonPage.setViewport({ width: WIDTH, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const qr = await page.evaluate(async (id: string) => (await fetch('/api/containers/' + id + '/qr-link').then((r) => r.json())).url as string, ids.box);
await anonPage.goto(qr, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 500));
await anonPage.screenshot({ path: OUT + '/18-card.png', fullPage: true });
await anon.close();

await browser.close();
console.log('picked:', picked);
console.log('after gate-out:', JSON.stringify(after, null, 1));
console.log('problems:', problems.length ? [...new Set(problems)] : 'none');
