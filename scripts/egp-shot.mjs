// The money in جنيه: the container's clock, the invoice, and a receipt that prints.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/egp';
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

const money = await p.evaluate(async () => {
  const inv = await (await fetch('/api/invoices', { credentials: 'include' })).json();
  return inv.invoices.slice(0, 3).map((i) => ({ id: i.id, no: i.no, currency: i.currency, total: i.total, paid: i.paid }));
});
console.log('invoices:', JSON.stringify(money));

await p.goto(base + '/containers/CT-0064', { waitUntil: 'networkidle2' });
await wait(3500);
console.log('clock:', await p.evaluate(() => document.querySelector('.pg-clock')?.textContent?.slice(0, 120)));
for (const w of ['light', 'dark']) { await theme(w); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: out + '/clock-' + w + '.png' }); }

const target = money[0];
await p.goto(base + '/money/' + encodeURIComponent(target.id), { waitUntil: 'networkidle2' });
await wait(3500);
console.log('invoice text:', await p.evaluate(() => document.querySelector('.pg-page-title')?.textContent + ' | ' + (document.body.innerText.match(/EGP[^\n]{0,12}/g) || []).slice(0, 3).join(' / ')));
for (const w of ['light', 'dark']) { await theme(w); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: out + '/invoice-' + w + '.png' }); }
await b.close();
