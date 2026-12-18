// The facts grid on the invoice page and on a vessel, at 390: no empty cell.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/facts';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
const shots = [['/money/inv-CT-0078', 'invoice', -1], ['/vessels/VS-001', 'vessel', 0]];
for (const [path, name, which] of shots) {
  await p.goto(base + path, { waitUntil: 'networkidle2', timeout: 60000 });
  await wait(4200);
  const info = await p.evaluate((idx) => {
    const grids = [...document.querySelectorAll('.pg-facts')];
    const target = idx < 0 ? grids[grids.length - 1] : grids[idx];
    if (target) target.scrollIntoView({ block: 'center' });
    return grids.map((g) => g.children.length);
  }, which);
  await wait(450);
  await p.screenshot({ path: out + '/' + name + '-facts.png' });
  console.log(name, JSON.stringify(info));
}
await b.close();
