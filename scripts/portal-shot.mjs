// The portal at 390 in both themes: the customer list, then one customer's file.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/portal';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (w) => { await p.evaluate((x) => { localStorage.setItem('pg_theme', x); document.documentElement.dataset.theme = x; }, w); await wait(500); };

await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});
await p.goto(base + '/portal', { waitUntil: 'networkidle2' });
await wait(3500);
console.log('parties:', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].slice(0, 4).map((n) => n.textContent.slice(0, 70))));
for (const w of ['light', 'dark']) { await theme(w); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: out + '/list-' + w + '.png' }); }

await theme('light');
await p.evaluate(() => { const btn = document.querySelector('.pg-money-item .pg-link-btn'); if (btn) btn.click(); });
await wait(3500);
console.log('account:', await p.evaluate(() => [...document.querySelectorAll('.pg-kpi')].map((k) => k.textContent)));
for (const w of ['light', 'dark']) { await theme(w); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: out + '/account-' + w + '.png' }); }
await b.close();
