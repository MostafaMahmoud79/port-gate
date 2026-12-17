import puppeteer from 'puppeteer-core';
const base = process.argv[2];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844 });
await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/', { waitUntil: 'networkidle2' }); await new Promise(r => setTimeout(r, 1200));
const d = await p.evaluate(async () => {
  const n = await (await fetch('/api/notifications')).json();
  const v = await (await fetch('/api/vessels')).json();
  const counts = {};
  for (const x of n.notifications) counts[x.kind] = (counts[x.kind] || 0) + 1;
  const vl = Array.isArray(v) ? v : (v.vessels || []);
  const st = {};
  for (const x of vl) st[x.status] = (st[x.status] || 0) + 1;
  return { total: n.notifications.length, counts, vesselStatus: st, sample: n.notifications.slice(0, 3).map(x => x.kind) };
});
console.log(JSON.stringify(d));
await b.close();
