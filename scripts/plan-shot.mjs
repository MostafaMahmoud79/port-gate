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
const plan = await p.evaluate(async () => (await (await fetch('/api/plan', { credentials: 'include' })).json()));
console.log('occupancy:', JSON.stringify(plan.occupancy));
console.log('waiting:', plan.waiting, 'suggestions:', plan.suggestions.length);
console.log('first:', JSON.stringify(plan.suggestions[0] || null).slice(0, 260));
await p.goto('http://127.0.0.1:3100/plan', { waitUntil: 'networkidle2' });
await wait(4000);
await p.screenshot({ path: '/tmp/attention/plan-light.png' });
await p.evaluate(() => { const h = [...document.querySelectorAll('h2')].find((n) => n.textContent.includes('الاقتراحات')); if (h) h.scrollIntoView({ block: 'start' }); });
await wait(700);
await p.screenshot({ path: '/tmp/attention/plan-suggestions-light.png' });
console.log('reasons:', await p.evaluate(() => [...document.querySelectorAll('.pg-money-line')].slice(-6).map((n) => n.textContent.slice(0, 90))));
await p.evaluate(() => { localStorage.setItem('pg_theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
await wait(600);
await p.screenshot({ path: '/tmp/attention/plan-dark.png' });
await b.close();
