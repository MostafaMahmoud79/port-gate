import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const OUT = process.argv[3] || '/tmp/set';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
const ids = await page.evaluate(async () => {
  const c = await (await fetch('/api/containers?status=in_yard', { credentials: 'include' })).json();
  return { container: c.containers?.[0]?.id ?? '' };
});
const shots = [
  ['01-dashboard', '/'],
  ['02-map', '/map', 4200],
  ['03-yard', '/yard'],
  ['04-containers', '/containers'],
  ['05-container-file', '/containers/' + ids.container],
  ['06-vessels', '/vessels'],
  ['07-vessel-file', '/vessels/VS-006'],
  ['08-gate', '/gate'],
  ['09-warehouses', '/warehouses'],
  ['10-reports', '/reports'],
  ['11-audit', '/audit'],
  ['12-people', '/people'],
  ['13-settings', '/settings']
];
for (const [name, path, extra] of shots) {
  await page.goto(base + path, { waitUntil: 'networkidle2', timeout: 60000 });
  await wait(extra || 1500);
  await page.screenshot({ path: OUT + '/' + name + '.png' });
  console.log('shot', name);
}
// notifications: open the bell on the dashboard
await page.goto(base + '/', { waitUntil: 'networkidle2' });
await wait(1500);
await page.click('.pg-bell button');
await wait(900);
await page.screenshot({ path: OUT + '/14-notifications.png' });
console.log('shot 14-notifications | container', ids.container);
await browser.close();
