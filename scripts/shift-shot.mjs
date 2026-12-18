// The shift screen at 390 in both themes: open with what moved inside it, then
// the closed record with its difference.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/shift';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (w) => { await p.evaluate((x) => { localStorage.setItem('pg_theme', x); document.documentElement.dataset.theme = x; }, w); await wait(450); };
const api = (path, body) => p.evaluate(async (u, bd) => {
  const r = await fetch(u, { method: bd ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, credentials: 'include', body: bd ? JSON.stringify(bd) : undefined });
  return r.json();
}, path, body);

await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });

// a shift with something in it: a float, an expense out, a receipt in
console.log('open', JSON.stringify(await api('/api/shift/open', { cashier: 'ST-002', float: 150, currency: 'USD' })));
console.log('expense', JSON.stringify(await api('/api/expenses', { category: 'utilities', description: 'كهربا الميزان', amount: 35, currency: 'USD', paidBy: 'ST-002' })));
const inv = (await api('/api/invoices')).invoices.find((i) => i.balance > 60);
console.log('payment', JSON.stringify(await api('/api/invoices/' + inv.id + '/payments', { amount: 40, currency: inv.currency, method: 'cash', receivedBy: 'ST-002' })));

await p.goto(base + '/shift', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(3200);
console.log('kpis', await p.evaluate(() => [...document.querySelectorAll('.pg-kpi')].map((k) => k.textContent)));
console.log('facts', await p.evaluate(() => [...document.querySelectorAll('.pg-fact')].map((f) => f.textContent)));
console.log('moves', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].map((li) => li.textContent)));
for (const w of ['light', 'dark']) { await theme(w); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: out + '/open-' + w + '.png' }); }

// close it, ten short of what the drawer should hold
const shift = (await api('/api/shift')).shift;
const expected = 150 + 40 - 35;
console.log('close', JSON.stringify(await api('/api/shift/close', { id: shift.id, counted: expected - 10, closedBy: 'ST-002', note: 'عشرة ناقصة في الدرج' })));
await p.goto(base + '/shift', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(3200);
console.log('closed-facts', await p.evaluate(() => [...document.querySelectorAll('.pg-fact')].map((f) => f.textContent)));
for (const w of ['light', 'dark']) { await theme(w); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: out + '/closed-' + w + '.png' }); }
await b.close();
