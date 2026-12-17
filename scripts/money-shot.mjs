// The money screen at 390, light and dark.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/money';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await wait(700);
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/money', { waitUntil: 'networkidle2' });
await wait(1600);
await page.evaluate(() => { localStorage.setItem('pg_theme', 'light'); document.documentElement.dataset.theme = 'light'; });
await wait(400);
await page.screenshot({ path: out + '/money-light.png' });
console.log('rows', await page.evaluate(() => [...document.querySelectorAll('.pg-rows li')].slice(0, 3).map((li) => li.textContent)));
console.log('kpis', await page.evaluate(() => [...document.querySelectorAll('.pg-kpi')].map((k) => k.textContent)));
await page.evaluate(() => { localStorage.setItem('pg_theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
await wait(500);
await page.screenshot({ path: out + '/money-dark.png' });
await browser.close();
