// The other half of the defect pass: what each role can and cannot do, asked of the
// server rather than read off the screen.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true });
await p.goto(base + '/', { waitUntil: 'networkidle2' });

const roles = ['manager', 'supervisor', 'clerk', 'accountant'];
const probes = [
  { label: 'tariff change', method: 'PUT', path: '/api/tariff', body: { freeDays: 5, rate20: 10, rate40: 20, dgMultiplier: 2, oogMultiplier: 1.5, currency: 'EGP' }, allowed: ['manager'] },
  { label: 'staff add', method: 'POST', path: '/api/staff', body: { nameAr: 'فحص', nameEn: 'Probe2', position: 'yard_planner', shift: 'morning', payBasis: 'day', rate: 5 }, allowed: ['manager'] },
  { label: 'audit read', method: 'GET', path: '/api/audit?limit=5', allowed: ['manager', 'supervisor', 'accountant'] },
  { label: 'expense', method: 'POST', path: '/api/expenses', body: { category: 'other', description: 'فحص الصلاحيات', amount: 1, currency: 'EGP', paidBy: 'ST-001' }, allowed: ['manager', 'supervisor', 'accountant'] },
  { label: 'shift close', method: 'POST', path: '/api/shift/close', body: { id: 'nope', counted: 0, closedBy: 'ST-001' }, allowed: ['manager', 'supervisor'] },
  { label: 'repair approve', method: 'POST', path: '/api/repairs/nope/approve', body: { approvedBy: 'ST-001', chargeAmount: 1 }, allowed: ['manager', 'supervisor'] }
];

const out = [];
for (const role of roles) {
  await p.evaluate(async (r) => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
    await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: r + '@yard.demo', password: 'yard2026' }) });
  }, role);
  for (const probe of probes) {
    const status = await p.evaluate(async (pr) => {
      const res = await fetch(pr.path, {
        method: pr.method,
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: pr.body ? JSON.stringify(pr.body) : undefined
      });
      return res.status;
    }, probe);
    const shouldAllow = probe.allowed.includes(role);
    // 403 means refused; anything else means the role got past the gate
    const passed = status !== 403 && status !== 401;
    const verdict = shouldAllow === passed ? 'ok' : 'MISMATCH';
    out.push({ role, probe: probe.label, status, expected: shouldAllow ? 'allowed' : 'refused', verdict });
  }
}
console.log(JSON.stringify(out.filter((r) => r.verdict !== 'ok'), null, 1));
console.log('checked', out.length, 'role/probe pairs;', out.filter((r) => r.verdict !== 'ok').length, 'mismatches');
await b.close();
