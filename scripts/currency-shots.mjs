import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto('http://127.0.0.1:3100/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
for (const [route, file] of [['money', 'money-390'], ['portal', 'portal-390']]) {
  await p.goto('http://127.0.0.1:3100/' + route, { waitUntil: 'networkidle2' });
  await wait(3200);
  await p.screenshot({ path: '/tmp/shift/' + file + '.png' });
  const txt = await p.evaluate(() => document.body.innerText.replace(/\n+/g, ' | '));
  console.log(route + ':', txt.slice(0, 240));
  if (route === 'money') console.log('money buttons:', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('button,a')].map((x) => (x.textContent || '').trim()).filter(Boolean).slice(0, 20))));
}
await b.close();
