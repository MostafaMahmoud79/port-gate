// The live build at 390: the shift, the repairs screen, the portal, and a bill
// timed on the deployed region (the latency question from yesterday).
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const out = process.argv[3] || '/tmp/live';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (w) => { await p.evaluate((x) => { localStorage.setItem('pg_theme', x); document.documentElement.dataset.theme = x; }, w); await wait(500); };

await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 90000 });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});

// how long a write takes on the deployed build: yesterday's three seconds
const timing = await p.evaluate(async () => {
  const repairs = await (await fetch('/api/repairs', { credentials: 'include' })).json();
  const done = repairs.repairs.find((r) => r.status === 'repaired');
  if (!done) return { skipped: 'no finished repair' };
  const t = Date.now();
  const res = await fetch('/api/repairs/' + done.id + '/bill', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: '{}' });
  return { status: res.status, ms: Date.now() - t };
});
console.log('bill on the deployed build:', JSON.stringify(timing));

const readTiming = await p.evaluate(async () => {
  const t = Date.now();
  await fetch('/api/repairs', { credentials: 'include' });
  return Date.now() - t;
});
console.log('read of /api/repairs on the deployed build:', readTiming + 'ms');

for (const [path, name] of [['/shift', 'shift'], ['/repairs', 'repairs'], ['/portal', 'portal']]) {
  await p.goto(base + path, { waitUntil: 'networkidle2', timeout: 90000 });
  await wait(4000);
  const title = await p.evaluate(() => document.querySelector('.pg-page-title')?.textContent || '');
  const rows = await p.evaluate(() => document.querySelectorAll('.pg-money-item').length);
  console.log(path, 'title=' + title, 'rows=' + rows);
  for (const w of ['light', 'dark']) {
    await theme(w);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: out + '/' + name + '-' + w + '.png' });
  }
}
await b.close();
