// The closed shift's own numbers, at 390 in both themes: expected, counted, and
// the difference stated plainly.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/shift';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (w) => { await p.evaluate((x) => { localStorage.setItem('pg_theme', x); document.documentElement.dataset.theme = x; }, w); await wait(450); };
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/shift', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(3600);
console.log('facts', await p.evaluate(() => [...document.querySelectorAll('.pg-fact')].map((f) => f.textContent)));
console.log('moves', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].map((li) => li.textContent)));
for (const w of ['light', 'dark']) {
  await theme(w);
  await p.evaluate(() => {
    const chip = document.querySelector('.pg-fact-wide .pg-chip');
    if (chip) chip.scrollIntoView({ block: 'center' });
  });
  await wait(450);
  await p.screenshot({ path: out + '/difference-' + w + '.png' });
  await p.evaluate(() => { const el = document.querySelector('.pg-rows'); if (el) el.scrollIntoView({ block: 'center' }); });
  await wait(400);
  await p.screenshot({ path: out + '/movements-' + w + '.png' });
}
await b.close();
