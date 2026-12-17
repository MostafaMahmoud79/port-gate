// On the deployed build: sign in, read the dashboard, take a box out at the
// gate, then read the same box in a brand-new session and in the database.
import puppeteer from 'puppeteer-core';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
const login = await page.evaluate(async () => {
  const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include',
    body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
  return r.status;
});
const dash = await page.evaluate(async () => (await fetch('/api/dashboard', { credentials: 'include' })).json());
console.log('login', login, '| in yard', dash?.containers?.inYard, '| month revenue', dash?.month?.revenue);
const pick = await page.evaluate(async () => {
  const r = await (await fetch('/api/containers?status=in_yard', { credentials: 'include' })).json();
  const c = r.containers?.[0];
  return c ? { id: c.id, number: c.number } : null;
});
console.log('picked', pick?.number);
if (pick) {
  const out = await page.evaluate(async (id) => {
    const r = await fetch('/api/containers/' + encodeURIComponent(id) + '/gate-out', {
      method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include',
      body: JSON.stringify({ staffId: 'ST-013', releasedTo: 'Nile Trading', condition: 'good', docNo: 'EIR-LIVE' }) });
    const body = await r.json();
    return { status: r.status, invoice: body?.invoice?.no, amount: body?.invoice?.total };
  }, pick.id);
  console.log('gate out', out);
  // a brand-new browser: nothing of the first session survives
  const fresh = await browser.createBrowserContext();
  const p2 = await fresh.newPage();
  await p2.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
  await p2.evaluate(async () => {
    await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include',
      body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
  });
  const again = await p2.evaluate(async (id) => {
    const r = await (await fetch('/api/containers/' + encodeURIComponent(id), { credentials: 'include' })).json();
    return { status: r?.container?.status, invoice: r?.container?.invoiceNo, gateOutAt: r?.container?.gateOutAt };
  }, pick.id);
  console.log('after a clean session', again);
  const pool = new Pool({ connectionString: readFileSync('/tmp/pgurl', 'utf8').trim(), max: 1, ssl: { rejectUnauthorized: false } });
  const c = await pool.connect();
  await c.query('begin');
  await c.query("select set_config('saha.position','operations_manager',true)");
  const row = await c.query('select status, invoice_no, gate_out_at from saha.containers where id = $1', [pick.id]);
  const aud = await c.query('select count(*) as n from saha.audit');
  await c.query('commit');
  console.log('in the database', row.rows[0], '| audit rows', aud.rows[0].n);
  c.release();
  await pool.end();
}
console.log('page errors', errors.slice(0, 4));
await browser.close();
