// The repairs screen at 390 in both themes: the list with its state and money,
// the survey form, and the refusal spoken in Arabic when a step is not allowed.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/repairs';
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

await p.goto(base + '/repairs', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(3200);
console.log('kpis', await p.evaluate(() => [...document.querySelectorAll('.pg-kpi')].map((k) => k.textContent)));
console.log('rows', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].map((li) => li.textContent)));
for (const w of ['light', 'dark']) { await theme(w); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: out + '/list-' + w + '.png' }); }

// the survey form, opened the way a person opens it
await theme('light');
await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'معاينة تلف'); if (btn) btn.click(); });
await wait(900);
await p.screenshot({ path: out + '/survey-light.png' });
await p.evaluate(() => { const dlg = document.querySelector('[role="dialog"]'); if (dlg) dlg.scrollTop = dlg.scrollHeight; });
await wait(500);
await p.screenshot({ path: out + '/survey-bottom-light.png' });
await p.keyboard.press('Escape');
await wait(600);

// a repair finished on a box that has no invoice: the refusal must be spoken, not silent
const boxes = (await api('/api/containers?pageSize=60')).containers.filter((c) => c.condition === 'damaged');
const invoices = (await api('/api/invoices')).invoices.map((i) => i.containerId);
const box = boxes.find((c) => !invoices.includes(c.id));
if (box) {
  const surveyed = await api('/api/containers/' + box.id + '/repairs', { damageCode: 'BENT-DOOR', surveyedBy: 'ST-002', estimate: 60, currency: 'USD', note: 'باب متعوّج' });
  await api('/api/repairs/' + surveyed.repair.id + '/approve', { approvedBy: 'ST-001', chargeAmount: 90 });
  await api('/api/repairs/' + surveyed.repair.id + '/done', { workshop: 'ورشة السلام', repairCost: 70 });
  console.log('finished', surveyed.repair.containerNumber);
}
await p.goto(base + '/repairs', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(3000);
await theme('light');
await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة'); if (btn) btn.click(); });
await wait(900);
await p.screenshot({ path: out + '/bill-dialog-light.png' });
await p.evaluate(() => { const btn = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة'); if (btn) btn.click(); });
await wait(1400);
await p.screenshot({ path: out + '/bill-refused-light.png' });
console.log('toast', await p.evaluate(() => [...document.querySelectorAll('.pg-toast, [role="status"]')].map((n) => n.textContent)));

// a refusal the server owns, spoken in Arabic: bill a repair that is not finished
const reps = (await api('/api/repairs')).repairs;
const surveyed = reps.find((r) => r.status === 'surveyed');
if (surveyed) {
  console.log('refused', JSON.stringify(await api('/api/repairs/' + surveyed.id + '/bill', {})));
}
await p.evaluate(async (id) => {
  const r = await fetch('/api/repairs/' + id + '/bill', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: '{}' });
  return r.status;
}, surveyed ? surveyed.id : 'none');
await wait(300);
await b.close();
