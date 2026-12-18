// Is the confirm button wired to React at all, and does a click reach its handler?
// Answer with the node's own React props and a patched fetch that records every call.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
p.on('console', (m) => console.log('console:', m.type(), m.text().slice(0, 240)));
p.on('pageerror', (e) => console.log('pageerror:', String(e).slice(0, 240)));

await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});

const prep = await p.evaluate(async () => {
  const boxes = (await (await fetch('/api/containers?pageSize=60', { credentials: 'include' })).json()).containers;
  const invoiced = (await (await fetch('/api/invoices', { credentials: 'include' })).json()).invoices.map((i) => i.containerId);
  const box = boxes.find((c) => c.condition === 'damaged' && !invoiced.includes(c.id));
  if (!box) return { error: 'none' };
  const s = await (await fetch('/api/containers/' + box.id + '/repairs', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ damageCode: 'DENT-R', surveyedBy: 'ST-002', estimate: 50, currency: 'USD', note: 'خبطة يمين' }) })).json();
  await fetch('/api/repairs/' + s.repair.id + '/approve', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ approvedBy: 'ST-001', chargeAmount: 80 }) });
  await fetch('/api/repairs/' + s.repair.id + '/done', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workshop: 'ورشة الفتح', repairCost: 60 }) });
  return { box: box.number };
});
console.log('prepared:', JSON.stringify(prep));

await p.goto(base + '/repairs', { waitUntil: 'networkidle2' });
await wait(3200);

// watch every fetch the page makes from here on
await p.evaluate(() => {
  window.__fetches = [];
  const real = window.fetch;
  window.fetch = (...args) => { window.__fetches.push(String(args[0])); return real(...args); };
});

await p.evaluate(() => {
  const row = [...document.querySelectorAll('.pg-money-item')].find((r) => r.textContent.includes('DENT-R'));
  const btn = row && [...row.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة');
  if (btn) btn.click();
});
await wait(900);

console.log('button react props:', await p.evaluate(() => {
  const btn = document.querySelector('.pg-modal-body .pg-btn-primary');
  if (!btn) return 'missing';
  const keys = Object.keys(btn).filter((k) => k.startsWith('__react'));
  const props = btn[keys.find((k) => k.startsWith('__reactProps')) || ''];
  return { keys, hasOnClick: Boolean(props && props.onClick), disabled: btn.disabled };
}));

// click it twice, once through CDP and once as a plain DOM call
const handle = await p.$('.pg-modal-body .pg-btn-primary');
if (handle) await handle.click();
await wait(6000);
console.log('after CDP click — fetches:', await p.evaluate(() => window.__fetches));
await p.evaluate(() => { const btn = document.querySelector('.pg-modal-body .pg-btn-primary'); if (btn) btn.click(); });
await wait(6000);
console.log('after DOM click — fetches:', await p.evaluate(() => window.__fetches),
  '| inline error:', await p.evaluate(() => document.querySelector('.pg-form-error')?.textContent || null),
  '| toasts:', await p.evaluate(() => [...document.querySelectorAll('.pg-toast')].map((n) => n.textContent)));
await b.close();
