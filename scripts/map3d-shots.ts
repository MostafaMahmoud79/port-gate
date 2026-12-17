import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const OUT = process.argv[3] || '/tmp/m3';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 140)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 140)); });
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include',
    body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});
await page.goto(base + '/map', { waitUntil: 'networkidle2', timeout: 45000 });
await new Promise((r) => setTimeout(r, 2500));
const click3d = await page.evaluate(() => {
  const buttons = Array.from(document.querySelectorAll('button'));
  const b = buttons.find((x) => (x.textContent || '').includes('مجسم') || (x.textContent || '').includes('3D'));
  if (b) { (b as HTMLButtonElement).click(); return true; }
  return false;
});
console.log('switched to 3D', click3d);
await new Promise((r) => setTimeout(r, 4000));
await page.screenshot({ path: OUT + '/map3d-a.png' });
const badge = await page.evaluate(() => document.querySelector('.pg-map3d-badge')?.textContent ?? '');
console.log('badge', badge);
await new Promise((r) => setTimeout(r, 9000));
await page.screenshot({ path: OUT + '/map3d-b.png' });
const badge2 = await page.evaluate(() => document.querySelector('.pg-map3d-badge')?.textContent ?? '');
console.log('badge later', badge2);
await page.screenshot({ path: OUT + '/map3d-c.png', fullPage: false });
console.log('errors', errors.slice(0, 5));
await browser.close();
