// The drawer and its expenses on the money screen, at 390, both themes.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/drawer';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (w) => { await p.evaluate((x) => { localStorage.setItem('pg_theme', x); document.documentElement.dataset.theme = x; }, w); await wait(400); };
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/money', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(3800);
console.log('kpis', await p.evaluate(() => [...document.querySelectorAll('.pg-kpi')].map((k) => k.textContent)));
console.log('rows', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].map((li) => li.textContent)));
for (const w of ['light', 'dark']) {
  await theme(w);
  await p.evaluate(() => {
    const el = [...document.querySelectorAll('.pg-card')].find((c) => (c.textContent || '').includes('الدرج والمصروفات'));
    if (el) el.scrollIntoView({ block: 'start' });
  });
  await wait(450);
  await p.screenshot({ path: out + '/drawer-' + w + '.png' });
}
await b.close();
