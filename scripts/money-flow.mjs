// The two money actions as a person does them on a phone: issue an invoice from
// the container, then collect against it from the money screen. Pass "-" as the
// container to skip issuing and collect on an invoice that already exists.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/moneyflow';
const box = process.argv[4] || 'CT-0064';
const take = Number(process.argv[5] || 50);
const givenNo = process.argv[6] || '';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (which) => {
  await p.evaluate((w) => { localStorage.setItem('pg_theme', w); document.documentElement.dataset.theme = w; }, which);
  await wait(450);
};
const clickText = async (sel, text) => p.evaluate((s, t2) => {
  const el = [...document.querySelectorAll(s)].find((x) => (x.textContent || '').includes(t2));
  if (!el) return false; el.click(); return true;
}, sel, text);

await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });

let invNo = givenNo;
if (box !== '-') {
  // 1. the container: issue its invoice
  await p.goto(base + '/containers/' + box, { waitUntil: 'networkidle2', timeout: 60000 });
  await wait(1800);
  console.log('action-before', await p.evaluate(() => document.querySelector('.pg-inline-actions')?.textContent));
  console.log('issue-clicked', await clickText('.pg-inline-actions button', 'إصدار'));
  await wait(5500);
  console.log('action-after', await p.evaluate(() => document.querySelector('.pg-inline-actions')?.textContent));
  const facts = await p.evaluate(() => document.querySelector('.pg-facts-money')?.textContent || '');
  console.log('money-facts', facts);
  invNo = facts.match(/INV-\d+/)?.[0] || '';
  await p.evaluate(() => window.scrollTo(0, 0));
  await theme('light');
  await p.screenshot({ path: out + '/issue-light.png' });
  // the invoice itself: its number, its state and what it says is left on it
  await p.evaluate(() => { const el = document.querySelector('.pg-facts-money'); if (el) el.scrollIntoView({ block: 'center' }); });
  await wait(450);
  await p.screenshot({ path: out + '/issue-facts-light.png' });
  await theme('dark');
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.screenshot({ path: out + '/issue-dark.png' });
  await p.evaluate(() => { const el = document.querySelector('.pg-facts-money'); if (el) el.scrollIntoView({ block: 'center' }); });
  await wait(450);
  await p.screenshot({ path: out + '/issue-facts-dark.png' });
}

// 2. the money screen: collect against that invoice
await p.goto(base + '/money', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(2200);
const opened = await p.evaluate((no) => {
  const li = [...document.querySelectorAll('.pg-money-item')].find((x) => (x.textContent || '').includes(no));
  const btn = [...(li?.querySelectorAll('button') || [])].find((x) => (x.textContent || '').includes('تحصيل'));
  if (!btn) return false; btn.click(); return true;
}, invNo);
console.log('collect-clicked', opened, invNo);
await wait(900);
await theme('light');
await p.screenshot({ path: out + '/collect-form-light.png' });
await p.evaluate((amt) => {
  const form = document.querySelector('form.pg-form');
  const amount = form?.querySelector('input.pg-input-num');
  if (!amount) return;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(amount, String(amt));
  amount.dispatchEvent(new Event('input', { bubbles: true }));
}, take);
await wait(400);
console.log('form-shows', await p.evaluate(() => document.querySelector('form.pg-form input.pg-input-num')?.value));
await p.screenshot({ path: out + '/collect-form-amount-light.png' });
await p.evaluate(() => { document.querySelector('form.pg-form')?.querySelector('button[type=submit]')?.click(); });
await wait(5000);
console.log('dialog-open', await p.evaluate(() => !!document.querySelector('form.pg-form')));
console.log('toast', await p.evaluate(() => [...document.querySelectorAll('.pg-toast-item, .pg-toast, [role=status]')].map((x) => x.textContent).filter(Boolean)));
console.log('rows', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].map((li) => li.textContent)));
console.log('kpis', await p.evaluate(() => [...document.querySelectorAll('.pg-kpi')].map((k) => k.textContent)));
console.log('prog', await p.evaluate(() => document.querySelector('.pg-prog-head')?.textContent));
await p.evaluate(() => window.scrollTo(0, 0));
await theme('light');
await p.screenshot({ path: out + '/collect-done-light.png' });
// the invoice rows themselves, which is where the balance moved
await p.evaluate(() => { const el = document.querySelector('.pg-rows'); if (el) el.scrollIntoView({ block: 'center' }); });
await wait(400);
await p.screenshot({ path: out + '/rows-light.png' });
await theme('dark');
await p.evaluate(() => window.scrollTo(0, 0));
await p.screenshot({ path: out + '/collect-done-dark.png' });
await p.evaluate(() => { const el = document.querySelector('.pg-rows'); if (el) el.scrollIntoView({ block: 'center' }); });
await wait(400);
await p.screenshot({ path: out + '/rows-dark.png' });
await b.close();
