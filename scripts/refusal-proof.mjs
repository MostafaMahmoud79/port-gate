// One deterministic path: a finished repair on a box with no invoice, its bill
// button clicked, its confirm clicked, and every visible consequence recorded.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});

// a box that is damaged and has no invoice, with a repair taken all the way to finished
const prep = await p.evaluate(async () => {
  const boxes = (await (await fetch('/api/containers?pageSize=60', { credentials: 'include' })).json()).containers;
  const invoiced = (await (await fetch('/api/invoices', { credentials: 'include' })).json()).invoices.map((i) => i.containerId);
  const box = boxes.find((c) => c.condition === 'damaged' && !invoiced.includes(c.id));
  if (!box) return { error: 'no box without an invoice' };
  const s = await (await fetch('/api/containers/' + box.id + '/repairs', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ damageCode: 'CRUSH-CORNER', surveyedBy: 'ST-002', estimate: 70, currency: 'USD', note: 'الركن متبهدل' }) })).json();
  await fetch('/api/repairs/' + s.repair.id + '/approve', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ approvedBy: 'ST-001', chargeAmount: 110 }) });
  await fetch('/api/repairs/' + s.repair.id + '/done', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workshop: 'ورشة النور', repairCost: 85 }) });
  return { box: box.number, repairId: s.repair.id };
});
console.log('prepared:', JSON.stringify(prep));

p.on('response', async (r) => {
  if (r.url().includes('/bill')) console.log('bill response:', r.status(), (await r.text().catch(() => '')).slice(0, 200));
});

await p.goto(base + '/repairs', { waitUntil: 'networkidle2' });
await wait(3200);
const opened = await p.evaluate(() => {
  const rows = [...document.querySelectorAll('.pg-money-item')];
  const row = rows.find((r) => r.textContent.includes('CRUSH-CORNER'));
  const btn = row && [...row.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة');
  if (btn) btn.click();
  return Boolean(btn);
});
console.log('bill button found and clicked:', opened);
await wait(900);
const confirm = await p.$('.pg-modal-body .pg-btn-primary');
console.log('confirm button present:', Boolean(confirm));
if (confirm) await confirm.click();
await wait(1800);
console.log('after confirm — modal open:', await p.evaluate(() => Boolean(document.querySelector('.pg-modal'))),
  '| inline error:', await p.evaluate(() => document.querySelector('.pg-form-error')?.textContent || null),
  '| toasts:', await p.evaluate(() => [...document.querySelectorAll('.pg-toast')].map((n) => n.textContent)));
await p.screenshot({ path: '/tmp/repairs/refused-proof.png' });
await b.close();
