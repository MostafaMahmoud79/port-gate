// The same call, made from the page itself: does it resolve, and is a service
// worker in the way?
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
p.on('pageerror', (e) => console.log('pageerror:', String(e).slice(0, 200)));
p.on('console', (m) => { if (m.type() === 'error') console.log('console-err:', m.text().slice(0, 200)); });

await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});

const prep = await p.evaluate(async () => {
  const boxes = (await (await fetch('/api/containers?pageSize=60', { credentials: 'include' })).json()).containers;
  const invoiced = (await (await fetch('/api/invoices', { credentials: 'include' })).json()).invoices.map((i) => i.containerId);
  const box = boxes.find((c) => c.condition === 'damaged' && !invoiced.includes(c.id));
  if (!box) return { error: 'none' };
  const s = await (await fetch('/api/containers/' + box.id + '/repairs', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ damageCode: 'CUT-L', surveyedBy: 'ST-002', estimate: 40, currency: 'USD', note: 'قطع شمال' }) })).json();
  await fetch('/api/repairs/' + s.repair.id + '/approve', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ approvedBy: 'ST-001', chargeAmount: 65 }) });
  await fetch('/api/repairs/' + s.repair.id + '/done', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workshop: 'ورشة الفتح', repairCost: 45 }) });
  return { id: s.repair.id, box: box.number };
});
console.log('prepared:', JSON.stringify(prep));

console.log('service worker controls the page:', await p.evaluate(() => Boolean(navigator.serviceWorker && navigator.serviceWorker.controller)));

const direct = await p.evaluate(async (id) => {
  const started = Date.now();
  try {
    const res = await fetch('/api/repairs/' + id + '/bill', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: '{}' });
    const text = await res.text();
    return { status: res.status, ms: Date.now() - started, body: text.slice(0, 160) };
  } catch (e) {
    return { error: String(e).slice(0, 160), ms: Date.now() - started };
  }
}, prep.id);
console.log('page-level fetch:', JSON.stringify(direct));
await b.close();
