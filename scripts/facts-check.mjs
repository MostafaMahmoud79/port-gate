// Every facts grid on the screens that have one: how many cells, and whether the
// last cell would leave a hole in its row.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const paths = ['/money/inv-CT-0078', '/money/inv-CT-0074', '/vessels/VS-001', '/warehouses/WH-001', '/gate', '/reports', '/yard'];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
for (const path of paths) {
  await p.goto(base + path, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 4200));
  const out = await p.evaluate(() => [...document.querySelectorAll('.pg-facts')].map((g) => {
    const cells = [...g.children];
    const last = cells[cells.length - 1];
    const span = last ? getComputedStyle(last).gridColumnEnd : '';
    return { n: cells.length, lastSpan: span, first: (cells[0]?.textContent || '').slice(0, 24) };
  }));
  console.log(path, JSON.stringify(out));
}
await b.close();
