import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 900 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto('http://127.0.0.1:3100/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
for (const path of ['/dashboard', '/containers', '/alerts']) {
  await p.goto('http://127.0.0.1:3100' + path, { waitUntil: 'networkidle2' });
  await wait(2500);
  await p.screenshot({ path: '/tmp/defect/' + path.replace(/\//g,'_').slice(1) + '-1280.png' });
}
await b.close();
