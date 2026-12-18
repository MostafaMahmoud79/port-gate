// The audit row for a money action, as the live build renders it.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const out = process.argv[3] || '/downloads/live-audit-money-row.png';
const seq = process.argv[4] || '126';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/audit', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 2500));
const found = await p.evaluate((s) => {
  const row = [...document.querySelectorAll('tbody tr')].find((tr) => (tr.textContent || '').trim().startsWith(s));
  if (!row) return null;
  row.scrollIntoView({ block: 'center' });
  return row.textContent;
}, seq);
console.log('row', found);
await new Promise((r) => setTimeout(r, 500));
await p.screenshot({ path: out });
await b.close();
