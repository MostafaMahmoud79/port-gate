import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const OUT = process.argv[3] || '/tmp/nf';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/audit', { waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: OUT + '/audit.png' });
const auditRows = await page.evaluate(() => document.querySelectorAll('.pg-table tbody tr').length);
await page.goto(base + '/yard', { waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: OUT + '/yard.png' });
const yardRows = await page.evaluate(() => document.querySelectorAll('.pg-row-btn').length);
await page.goto(base + '/', { waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 1200));
await page.click('.pg-bell button');
await new Promise((r) => setTimeout(r, 900));
await page.screenshot({ path: OUT + '/notif.png' });
const count = await page.evaluate(() => document.querySelectorAll('.pg-notif-item').length);
const firstHref = await page.evaluate(() => {
  const btn = document.querySelector('.pg-notif-main');
  return btn ? btn.textContent?.slice(0, 60) : null;
});
// tap the first notification and see where it lands
if (count > 0) {
  await page.click('.pg-notif-main');
  await new Promise((r) => setTimeout(r, 1600));
  await page.screenshot({ path: OUT + '/notif-landed.png' });
}
const url = page.url();
console.log('audit rows', auditRows, '| yard rows', yardRows, '| notifications', count, '| first', firstHref);
console.log('landed on', url, '| errors', errs.slice(0, 3));
await browser.close();
