import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const OUT = process.argv[3] || '/tmp/th';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message.slice(0, 100)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// login screen, light then dark
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await wait(1200);
await page.screenshot({ path: OUT + '/login-light.png' });
await page.click('.pg-icon-btn-soft');
await wait(900);
await page.screenshot({ path: OUT + '/login-dark.png' });
const theme = await page.evaluate(() => document.documentElement.dataset.theme);
// sign in, then the dashboard and the map in dark
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/', { waitUntil: 'networkidle2' });
await wait(2000);
await page.screenshot({ path: OUT + '/dash-dark.png' });
await page.goto(base + '/map', { waitUntil: 'networkidle2' });
await wait(2600);
await page.screenshot({ path: OUT + '/map-dark.png' });
await page.goto(base + '/containers/CT-0039', { waitUntil: 'networkidle2' });
await wait(2000);
await page.screenshot({ path: OUT + '/container-dark.png' });
console.log('theme after toggle', theme, '| errors', errs.slice(0, 3));
await browser.close();
