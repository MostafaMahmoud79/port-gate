import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto('http://127.0.0.1:3100/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto('http://127.0.0.1:3100/money', { waitUntil: 'networkidle2' });
await wait(4000);
await p.evaluate(() => { const el = [...document.querySelectorAll('button,a')].find((x) => (x.textContent || '').trim() === 'الوردية'); if (el) el.click(); });
await wait(6000);
await p.screenshot({ path: '/tmp/shift/shift-390.png' });
const clicked = await p.evaluate(() => {
  const el = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('افتح وردية'));
  if (el) { el.click(); return true; }
  return false;
});
await wait(2500);
await p.screenshot({ path: '/tmp/shift/shift-open-390.png' });
console.log('opened dialog:', clicked);
console.log((await p.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 400));
await b.close();
