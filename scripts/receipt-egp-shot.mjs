import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/egp';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/money/' + encodeURIComponent('inv-CT-0074'), { waitUntil: 'networkidle2' });
await wait(3500);
const clicked = await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'اطبع الإيصال' || x.textContent.trim().includes('الإيصال'));
  if (btn) { btn.click(); return btn.textContent.trim(); }
  return null;
});
console.log('clicked:', clicked);
await wait(1200);
console.log('receipt text:', await p.evaluate(() => document.querySelector('.pg-receipt')?.innerText?.slice(0, 220)));
await p.screenshot({ path: out + '/receipt-light.png' });
await p.evaluate(() => { localStorage.setItem('pg_theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
await wait(600);
await p.screenshot({ path: out + '/receipt-dark.png' });
await b.close();
