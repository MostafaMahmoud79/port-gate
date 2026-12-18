// One invoice opened, at 390, both themes: the record, then a receipt on its own.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/invdet';
const inv = process.argv[4] || 'inv-CT-0078';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (w) => { await p.evaluate((x) => { localStorage.setItem('pg_theme', x); document.documentElement.dataset.theme = x; }, w); await wait(400); };
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/money/' + inv, { waitUntil: 'networkidle2', timeout: 60000 });
await wait(4200);
console.log('title', await p.evaluate(() => document.querySelector('.pg-page-title')?.textContent));
console.log('kpis', await p.evaluate(() => [...document.querySelectorAll('.pg-kpi')].map((k) => k.textContent)));
console.log('prog', await p.evaluate(() => document.querySelector('.pg-prog-head')?.textContent));
console.log('receipts', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].map((li) => li.textContent)));
for (const w of ['light', 'dark']) {
  await theme(w);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.screenshot({ path: out + '/detail-' + w + '.png' });
  await p.evaluate(() => { const el = document.querySelector('.pg-rows'); if (el) el.scrollIntoView({ block: 'center' }); });
  await wait(400);
  await p.screenshot({ path: out + '/receipts-' + w + '.png' });
}
// a receipt of its own: the print is a no-op here, the page still renders it
await p.evaluate(() => { window.print = () => {}; });
await theme('light');
const clicked = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('.pg-money-item button')].find((x) => (x.textContent || '').includes('طباعة'));
  if (!btn) return false; btn.click(); return true;
});
console.log('receipt-clicked', clicked);
await wait(900);
console.log('receipt-title', await p.evaluate(() => document.querySelector('.pg-page-title')?.textContent));
console.log('receipt-body', await p.evaluate(() => document.querySelector('.pg-receipt')?.textContent?.slice(0, 200)));
await p.screenshot({ path: out + '/receipt-light.png' });
await theme('dark');
await p.screenshot({ path: out + '/receipt-dark.png' });
await b.close();
