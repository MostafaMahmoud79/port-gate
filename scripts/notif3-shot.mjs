import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const OUT = process.argv[3] || '/tmp/n4';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errs = [];
page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/', { waitUntil: 'networkidle2' });
await wait(1600);
// LIGHT: sheet open
await page.click('.pg-bell button'); await wait(700);
await page.screenshot({ path: OUT + '/sheet-light.png' });
const box = await page.evaluate(() => {
  const el = document.querySelector('.pg-notif'), nav = document.querySelector('.pg-quick-tabs');
  const r = el && el.getBoundingClientRect(), n = nav && nav.getBoundingClientRect();
  return { sheetTop: r && Math.round(r.top), sheetBottom: r && Math.round(r.bottom), h: r && Math.round(r.height), navTop: n && Math.round(n.top) };
});
// DARK: toggle first (this closes the sheet), then open the sheet
await page.click('.pg-topbar-actions .pg-icon-btn'); await wait(900);
await page.screenshot({ path: OUT + '/header-dark.png', clip: { x: 0, y: 0, width: 390, height: 120 } });
await page.click('.pg-bell button'); await wait(800);
await page.screenshot({ path: OUT + '/sheet-dark.png' });
// dark containers table (used to be white-on-white)
await page.click('.pg-bell button'); await wait(400);
await page.goto(base + '/containers', { waitUntil: 'networkidle2' }); await wait(1800);
await page.screenshot({ path: OUT + '/containers-dark.png' });
// dark vessel file
const vs = await page.evaluate(async () => (await (await fetch('/api/vessels')).json()));
const list = Array.isArray(vs) ? vs : (vs.vessels || vs.items || []);
const vid = list[0] && (list[0].id || list[0].vesselId);
if (vid) {
  await page.goto(base + '/vessels/' + encodeURIComponent(vid), { waitUntil: 'networkidle2' });
  await wait(2600);
  await page.screenshot({ path: OUT + '/vessel-dark.png' });
  await page.screenshot({ path: OUT + '/vessel-dark-full.png', fullPage: true });
}
// light container file: progress bar + numbers
await page.goto(base + '/containers', { waitUntil: 'networkidle2' }); await wait(1200);
await page.click('.pg-topbar-actions .pg-icon-btn'); await wait(600);
const cid = await page.evaluate(async () => {
  const r = await (await fetch('/api/containers?limit=1')).json();
  const l = Array.isArray(r) ? r : (r.containers || r.items || []);
  return l[0] && (l[0].number || l[0].id);
});
if (cid) { await page.goto(base + '/containers/' + encodeURIComponent(cid), { waitUntil: 'networkidle2' }); await wait(2200); await page.screenshot({ path: OUT + '/container-light.png' }); await page.screenshot({ path: OUT + '/container-light-full.png', fullPage: true }); }
console.log('sheet', JSON.stringify(box), '| vid', vid, '| cid', cid, '| errors', errs.slice(0, 3));
await browser.close();
