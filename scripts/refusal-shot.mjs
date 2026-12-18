// The refusal, captured after the request has actually come back: the bill
// endpoint takes a few seconds, so the shot waits for the answer, not a guess.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/repairs';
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

const prep = await p.evaluate(async () => {
  const boxes = (await (await fetch('/api/containers?pageSize=60', { credentials: 'include' })).json()).containers;
  const invoiced = (await (await fetch('/api/invoices', { credentials: 'include' })).json()).invoices.map((i) => i.containerId);
  const box = boxes.find((c) => c.condition === 'damaged' && !invoiced.includes(c.id));
  if (!box) return { error: 'none' };
  const s = await (await fetch('/api/containers/' + box.id + '/repairs', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ damageCode: 'BENT-RAIL', surveyedBy: 'ST-002', estimate: 75, currency: 'USD', note: 'قضيب متعوّج' }) })).json();
  await fetch('/api/repairs/' + s.repair.id + '/approve', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ approvedBy: 'ST-001', chargeAmount: 120 }) });
  await fetch('/api/repairs/' + s.repair.id + '/done', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workshop: 'ورشة النور', repairCost: 90 }) });
  return { box: box.number };
});
console.log('prepared:', JSON.stringify(prep));

await p.goto(base + '/repairs', { waitUntil: 'networkidle2' });
await wait(3200);
await p.evaluate(() => {
  const row = [...document.querySelectorAll('.pg-money-item')].find((r) => r.textContent.includes('BENT-RAIL'));
  const btn = row && [...row.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة');
  if (btn) btn.click();
});
await wait(900);
const confirm = await p.$('.pg-modal-body .pg-btn-primary');
if (confirm) await confirm.click();
// the request takes about three seconds; wait for the answer, then look
await wait(6000);
console.log('inline error:', await p.evaluate(() => document.querySelector('.pg-form-error')?.textContent || null));
await p.screenshot({ path: out + '/refused-light.png' });
await p.evaluate(() => { localStorage.setItem('pg_theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
await wait(700);
await p.screenshot({ path: out + '/refused-dark.png' });

// and the survey dialog with its corner controls and its reason line
await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'معاينة تلف'); if (btn) btn.click(); });
await wait(900);
await p.evaluate(() => { const m = document.querySelector('.pg-modal'); if (m) m.scrollTop = m.scrollHeight; const body = document.querySelector('.pg-modal-body'); if (body) body.scrollTop = body.scrollHeight; });
await wait(500);
await p.evaluate(() => { localStorage.setItem('pg_theme', 'light'); document.documentElement.dataset.theme = 'light'; });
await wait(500);
await p.screenshot({ path: out + '/survey-bottom-light.png' });
await b.close();
