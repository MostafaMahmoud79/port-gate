import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const OUT = process.argv[3] || '/tmp/n2';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errs = [];
page.on('pageerror', (e) => errs.push(e.message.slice(0, 100)));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/', { waitUntil: 'networkidle2' });
await wait(1600);
// light: the sheet open
await page.click('.pg-bell button');
await wait(800);
await page.screenshot({ path: OUT + '/sheet-light.png' });
const box = await page.evaluate(() => {
  const el = document.querySelector('.pg-notif');
  const nav = document.querySelector('.pg-quick-tabs');
  const r = el ? el.getBoundingClientRect() : null;
  const n = nav ? nav.getBoundingClientRect() : null;
  return { sheetBottom: r ? Math.round(r.bottom) : null, sheetTop: r ? Math.round(r.top) : null, navTop: n ? Math.round(n.top) : null, h: r ? Math.round(r.height) : null };
});
// dark: toggle from the header, sheet open
await page.click('.pg-topbar-actions .pg-icon-btn');
await wait(900);
await page.screenshot({ path: OUT + '/sheet-dark.png' });
await page.click('.pg-bell button');
await wait(500);
await page.click('.pg-bell button');
await wait(600);
await page.screenshot({ path: OUT + '/sheet-dark-2.png' });
// header with the toggle
await page.screenshot({ path: OUT + '/header-dark.png', clip: { x: 0, y: 0, width: 390, height: 80 } });
// a page that used to be wrong in dark: the vessel file
await page.goto(base + '/vessels/VS-006', { waitUntil: 'networkidle2' });
await wait(1800);
await page.screenshot({ path: OUT + '/vessel-dark.png' });
console.log('sheet', JSON.stringify(box), '| errors', errs.slice(0, 3));
await browser.close();
