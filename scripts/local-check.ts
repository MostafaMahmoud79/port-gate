/* Local sweep: signs in at phone width, walks every screen, saves a screenshot
   per screen and fails on console errors, failed requests or an error state.
   Usage: node scripts/local-check.ts [baseUrl] [width] */
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] || 'http://localhost:3000';
const WIDTH = Number(process.argv[3] || 390);
const OUT = '/tmp/shots';
mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

const problems: string[] = [];

const watch = (page: import('puppeteer-core').Page, label: string) => {
  page.on('pageerror', (e) => problems.push(label + ' pageerror: ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(label + ' console: ' + m.text().slice(0, 200)); });
  page.on('requestfailed', (r) => problems.push(label + ' requestfailed: ' + r.url().slice(0, 120)));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(label + ' http ' + r.status() + ': ' + r.url().slice(0, 120)); });
};

const page = await browser.newPage();
await page.setViewport({ width: WIDTH, height: 844, isMobile: WIDTH < 700, hasTouch: WIDTH < 700, deviceScaleFactor: 2 });
watch(page, 'login');
await page.goto(base + '/login', { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForSelector('input[type="email"]', { timeout: 20000 });
await page.type('input[type="email"]', 'manager@yard.demo');
await page.type('input[type="password"]', 'yard2026');
await page.screenshot({ path: OUT + '/01-login.png' });
await page.click('button[type=submit]');
await page.waitForFunction(() => !location.pathname.includes('/login'), { timeout: 30000 });
await page.waitForNetworkIdle({ idleTime: 400, timeout: 20000 }).catch(() => undefined);

// Ids for the detail screens, read from the same session the app uses.
const ids = await page.evaluate(async () => {
  const boxes = await fetch('/api/containers?pageSize=6').then((r) => r.json());
  const vessels = await fetch('/api/vessels').then((r) => r.json());
  const inYard = boxes.containers.find((c: { status: string }) => c.status === 'in_yard') ?? boxes.containers[0];
  return { box: inYard.id, vessel: vessels.vessels[0].id };
});

const shots: Array<[string, string]> = [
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
  ['14-invoice', '/invoice/' + ids.box]
];

for (const [name, route] of shots) {
  const p = await browser.newPage();
  await p.setViewport({ width: WIDTH, height: 844, isMobile: WIDTH < 700, hasTouch: WIDTH < 700, deviceScaleFactor: 2 });
  watch(p, name);
  await p.goto(base + route, { waitUntil: 'networkidle2', timeout: 60000 });
  await p.waitForNetworkIdle({ idleTime: 500, timeout: 20000 }).catch(() => undefined);
  await new Promise((r) => setTimeout(r, 350));
  const bad = await p.evaluate(() => {
    const err = document.querySelector('.pg-state-error');
    const empty = document.querySelector('.pg-state-title');
    return err ? 'error state' : (empty && document.body.textContent?.includes('common.error') ? 'error text' : '');
  });
  if (bad) problems.push(name + ': ' + bad);
  await p.screenshot({ path: OUT + '/' + name + '.png', fullPage: true });
  await p.screenshot({ path: OUT + '/top-' + name + '.png' });
  await p.close();
}

// The QR card is public: no session cookie in a fresh context.
const anon = await browser.createBrowserContext();
const anonPage = await anon.newPage();
await anonPage.setViewport({ width: WIDTH, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
watch(anonPage, 'card');
const qr = await page.evaluate(async (id: string) => {
  const r = await fetch('/api/containers/' + id + '/qr-link').then((res) => res.json());
  return r.url as string;
}, ids.box);
await anonPage.goto(qr, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 400));
await anonPage.screenshot({ path: OUT + '/15-card.png', fullPage: true });
await anon.close();

await browser.close();
console.log('shots:', OUT);
if (problems.length) {
  console.log('PROBLEMS');
  for (const p of [...new Set(problems)]) console.log('- ' + p);
  process.exitCode = 1;
} else {
  console.log('no problems');
}
