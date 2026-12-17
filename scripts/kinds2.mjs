import puppeteer from 'puppeteer-core';
const base = process.argv[2];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/', { waitUntil: 'networkidle2' });
const out = await p.evaluate(async () => {
  const v1 = await (await fetch('/api/vessels')).json();
  const n1 = await (await fetch('/api/notifications')).json();
  const n2 = await (await fetch('/api/notifications')).json();
  const k = (n) => { const c = {}; for (const x of n.notifications) c[x.kind] = (c[x.kind] || 0) + 1; return c; };
  return { statuses: (v1.vessels || []).map(v => v.status), first: k(n1), second: k(n2), storageSample: n2.notifications.find(x => x.kind === 'storage') };
});
console.log(JSON.stringify(out));
await b.close();
