// Proof shots: the audit log and a storage clock card, at 390, light.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/fix';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await wait(600);
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });

await page.goto(base + '/audit', { waitUntil: 'networkidle2' });
await wait(1600);
await page.evaluate(() => { localStorage.setItem('pg_theme', 'light'); document.documentElement.dataset.theme = 'light'; });
await wait(300);
await page.screenshot({ path: out + '/audit-light.png' });
const rows = await page.evaluate(() => [...document.querySelectorAll('.pg-table tbody tr')].slice(0, 6).map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent).join(' | ')));
console.log('audit rows', JSON.stringify(rows, null, 1));

await page.goto(base + '/containers/CT-0030', { waitUntil: 'networkidle2' });
await wait(1500);
await page.screenshot({ path: out + '/clock-light.png' });
const hint = await page.evaluate(() => [...document.querySelectorAll('.pg-hint')].map((n) => n.textContent).slice(0, 4));
console.log('hints', JSON.stringify(hint));
await browser.close();
