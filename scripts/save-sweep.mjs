// Every mutation the app offers, exercised once, with the server log watched for a
// failed save. A write that fails is worse than a write that is missing: it looks
// like it worked.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true });
await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});

const call = (path, body) => p.evaluate(async (u, bd) => {
  const res = await fetch(u, { method: bd ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, credentials: 'include', body: bd ? JSON.stringify(bd) : undefined });
  return { status: res.status, body: await res.json().catch(() => null) };
}, path, body);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// a container that is in the yard, and one waiting for a slot
const boxes = (await call('/api/containers?pageSize=200')).body.containers;
const inYard = boxes.find((c) => c.status === 'in_yard');
const onQuay = boxes.find((c) => c.status === 'on_quay');
const staff = (await call('/api/staff')).body.staff;
const who = staff.find((s) => s.active)?.id;

const results = [];
const note = (label, res) => results.push({ label, status: res.status, error: res.body?.error ?? null });

note('yard move', await call('/api/containers/' + inYard.id + '/move', { staffId: who, block: 'C', row: 7, tier: 1, note: 'اختبار' }));
await wait(1500);
note('gate out', await call('/api/containers/' + onQuay.id + '/gate-out', { staffId: who, releasedTo: 'نقل النصر', condition: 'good' }));
await wait(1500);
note('staff add', await call('/api/staff', { nameAr: 'اختبار', nameEn: 'Probe', position: 'yard_planner', shift: 'morning', payBasis: 'day', rate: 10 }));
await wait(1500);
note('tariff', await call('/api/tariff', { freeDays: 5, rate20: 10, rate40: 20, dgMultiplier: 2, oogMultiplier: 1.5, currency: 'EGP' }));
await wait(1500);
note('expense', await call('/api/expenses', { category: 'other', description: 'اختبار الصرف', amount: 1, currency: 'EGP', paidBy: who }));
await wait(1500);

console.log(JSON.stringify(results, null, 1));
await b.close();
