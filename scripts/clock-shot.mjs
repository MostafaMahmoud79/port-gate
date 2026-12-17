import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await wait(600);
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/containers/CT-0030', { waitUntil: 'networkidle2' });
await wait(1400);
await page.evaluate(() => { localStorage.setItem('pg_theme', 'light'); document.documentElement.dataset.theme = 'light'; });
await wait(300);
await page.evaluate(() => {
  const hint = [...document.querySelectorAll('.pg-hint')].find((n) => (n.textContent || '').includes('الساعة'));
  if (hint) hint.scrollIntoView({ block: 'center' });
});
await wait(500);
await page.screenshot({ path: '/tmp/fix/clock-hint.png' });
console.log(await page.evaluate(() => [...document.querySelectorAll('.pg-hint')].map((n) => n.textContent).find((x) => x.includes('الساعة'))));
await browser.close();
