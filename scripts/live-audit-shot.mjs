// The audit screen on the deployed URL, at 390, light.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const out = process.argv[3] || '/downloads/live-audit-390.png';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(base + '/login', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(900);
await page.type('input[type="email"]', 'manager@yard.demo');
await page.type('input[type="password"]', 'yard2026');
await page.evaluate(() => { const f = document.querySelector('form'); if (f instanceof HTMLFormElement) f.requestSubmit(); });
await page.waitForFunction(() => !location.pathname.includes('/login'), { timeout: 30000 });
await page.goto(base + '/audit', { waitUntil: 'networkidle2' });
await wait(1800);
await page.evaluate(() => { localStorage.setItem('pg_theme', 'light'); document.documentElement.dataset.theme = 'light'; document.documentElement.style.colorScheme = 'light'; });
await wait(400);
const chip = await page.evaluate(() => {
  const el = document.querySelector('.pg-chip');
  return el ? el.textContent : 'no chip';
});
const url = page.url();
const rows = await page.evaluate(() => [...document.querySelectorAll('.pg-table tbody tr')].slice(0, 3).map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent).join(' | ')));
console.log('url', url);
console.log('chip', chip);
console.log('rows', JSON.stringify(rows, null, 1));
await page.screenshot({ path: out });
await browser.close();
