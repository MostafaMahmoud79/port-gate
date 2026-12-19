// Every write, then read it back from the database. A save that returns 200 and
// stores nothing looks exactly like success; this is the test that catches it.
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
const get = async (path) => (await call(path)).body;

const rows = [];
const check = (label, wrote, expected, actual) => rows.push({
  label, write: wrote.status, ok: wrote.status >= 200 && wrote.status < 300 && JSON.stringify(expected) === JSON.stringify(actual),
  expected, actual
});

const boxes = (await get('/api/containers?pageSize=300')).containers;
const yardBox = boxes.find((c) => c.status === 'in_yard' && !c.dg);
const quayBox = boxes.find((c) => c.status === 'on_quay');
const staffList = (await get('/api/staff')).staff;
const who = staffList.find((s) => s.active && s.position === 'yard_planner')?.id ?? staffList.find((s) => s.active).id;
const cashier = staffList.find((s) => s.active).id;

/* 1. yard move — position, block, row, tier */
let w, c;
const block = yardBox.position?.block === 'D' ? 'C' : 'D';
w = await call('/api/containers/' + yardBox.id + '/move', { staffId: who, block, row: 4, tier: 2, note: 'اختبار الحفظ' });
await wait(1200);
c = (await get('/api/containers/' + yardBox.id)).container;
check('yard move position', w, [block, 4, 2], [c.position?.block, c.position?.row, c.position?.tier]);

/* 2. gate out */
w = await call('/api/containers/' + quayBox.id + '/gate-out', { staffId: who, releasedTo: 'نقل اختبار', condition: 'good' });
await wait(1200);
c = (await get('/api/containers/' + quayBox.id)).container;
check('gate out status', w, 'delivered', c.status);

/* 3. staff add */
w = await call('/api/staff', { nameAr: 'محمد اختبار', nameEn: 'Probe Person', position: 'yard_planner', shift: 'morning', payBasis: 'day', rate: 350 });
await wait(1200);
const added = (await get('/api/staff')).staff.find((s) => s.name.en === 'Probe Person');
check('staff add', w, ['Probe Person', 350], [added?.name.en, added?.rate]);

/* 4. tariff — read back the whole priced shape */
const tariffBefore = (await get('/api/tariff')).tariff;
const put = (path, body) => p.evaluate(async (u, bd) => {
  const res = await fetch(u, { method: 'PUT', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify(bd) });
  return { status: res.status, body: await res.json().catch(() => null) };
}, path, body);
w = await put('/api/tariff', { ...tariffBefore, freeDays: 7, rate20: 22, rate40: 45, dgMultiplier: 2.5, oogMultiplier: 1.6, currency: 'EGP' });
await wait(1200);
const tariffAfter = (await get('/api/tariff')).tariff;
check('tariff edit', w, [7, 22, 45, 2.5, 1.6, 'EGP'],
  [tariffAfter.freeDays, tariffAfter.rate20, tariffAfter.rate40, tariffAfter.dgMultiplier, tariffAfter.oogMultiplier, tariffAfter.currency]);
await put('/api/tariff', { ...tariffBefore });

/* 5. expense */
w = await call('/api/expenses', { category: 'other', description: 'اختبار الحفظ', amount: 12, currency: 'EGP', paidBy: who });
await wait(1200);
const exp = (await get('/api/expenses')).expenses.find((e) => e.description === 'اختبار الحفظ');
check('expense', w, [12, 'EGP'], [exp?.amount, exp?.currency]);

/* 6. container invoice */
const billable = (await get('/api/containers?pageSize=300')).containers.find((x) => x.status === 'in_yard' && x.id !== yardBox.id && !x.invoiceId);
w = await call('/api/containers/' + billable.id + '/invoice', {});
await wait(1500);
const inv = (await get('/api/invoices')).invoices.find((i) => i.containerId === billable.id);
check('container invoice', w, [billable.id, 'EGP'], [inv?.containerId, inv?.currency]);

/* 7. payment on that invoice, then read the balance back */
if (inv) {
  const before = inv.paid ?? 0;
  w = await call('/api/invoices/' + inv.id + '/payments', { amount: 5, method: 'cash', currency: 'EGP', receivedBy: who });
  await wait(1500);
  const after = (await get('/api/invoices')).invoices.find((i) => i.id === inv.id);
  check('payment', w, before + 5, after?.paid);
}

/* 8. repair chain: survey → approve → done → bill */
const repairBox = billable;
w = await call('/api/containers/' + repairBox.id + '/repairs', { damageCode: 'DENT', estimate: 100, currency: 'EGP', surveyedBy: who, note: 'اختبار الحفظ' });
await wait(1500);
let repair = (await get('/api/repairs')).repairs.find((r) => r.containerId === repairBox.id && r.damageCode === 'DENT');
check('repair survey', w, 'surveyed', repair?.status);
if (repair) {
  w = await call('/api/repairs/' + repair.id + '/approve', { chargeAmount: 120, approvedBy: who });
  await wait(1500);
  repair = (await get('/api/repairs')).repairs.find((r) => r.id === repair.id);
  check('repair approve', w, ['approved', 120], [repair?.status, repair?.chargeAmount]);
  w = await call('/api/repairs/' + repair.id + '/done', { workshop: 'ورشة اختبار', repairCost: 80 });
  await wait(1500);
  repair = (await get('/api/repairs')).repairs.find((r) => r.id === repair.id);
  check('repair done', w, ['repaired', 'ورشة اختبار'], [repair?.status, repair?.workshop]);
  w = await call('/api/repairs/' + repair.id + '/bill', {});
  await wait(1500);
  repair = (await get('/api/repairs')).repairs.find((r) => r.id === repair.id);
  check('repair billed', w, true, Boolean(repair?.invoiceId));
}

/* 9. shift open → close */
const shiftNow = (await get('/api/shift')).shift;
if (!shiftNow) {
  w = await call('/api/shift/open', { cashier, float: 500, currency: 'EGP' });
  await wait(1200);
  check('shift open', w, [500, 'EGP'], [(await get('/api/shift')).shift?.float, (await get('/api/shift')).shift?.currency]);
}
const mismatch = await call('/api/shift/open', { cashier, float: 1, currency: 'USD' });
rows.push({ label: 'shift currency guard', write: mismatch.status, ok: mismatch.status === 400, expected: 400, actual: mismatch.status });
const open = (await get('/api/shift')).shift;
if (open) {
  w = await call('/api/shift/close', { id: open.id, counted: open.float, closedBy: cashier, note: 'اختبار الحفظ' });
  await wait(1200);
  const last = (await get('/api/shift')).lastClosed;
  check('shift close', w, [open.id, true], [last?.id, Boolean(last?.closedAt)]);
}

console.log(JSON.stringify(rows, null, 1));
console.log(rows.filter((r) => !r.ok).length + ' failed of ' + rows.length);
await b.close();
