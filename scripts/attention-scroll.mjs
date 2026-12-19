import puppeteer from 'puppeteer-core';

const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto('http://127.0.0.1:3100/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});
await p.goto('http://127.0.0.1:3100/alerts', { waitUntil: 'networkidle2' });
await wait(4000);
await p.screenshot({ path: '/tmp/attention/alerts-light.png' });
const boxesHead = await p.evaluate(() => {
  const h = [...document.querySelectorAll('h2')].find((n) => n.textContent.includes('عدّت أيامها'));
  if (h) h.scrollIntoView({ block: 'start' });
  return Boolean(h);
});
await wait(700);
console.log('boxes section found:', boxesHead);
console.log('more link:', await p.evaluate(() => document.querySelector('.pg-attention-more')?.textContent));
console.log('total row:', await p.evaluate(() => document.querySelectorAll('.pg-attention-total').length));
await p.screenshot({ path: '/tmp/attention/boxes-light.png' });
await p.evaluate(() => { localStorage.setItem('pg_theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
await wait(600);
await p.screenshot({ path: '/tmp/attention/boxes-dark.png' });
await b.close();
