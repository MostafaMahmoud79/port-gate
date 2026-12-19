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

const before = await p.evaluate(async () => {
  const plan = await (await fetch('/api/plan', { credentials: 'include' })).json();
  const s = plan.suggestions[0];
  return { id: s.containerId, number: s.number, pos: s.position, waiting: plan.waiting };
});
console.log('before:', JSON.stringify(before));

await p.goto('http://127.0.0.1:3100/plan', { waitUntil: 'networkidle2' });
await wait(4000);
await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حطها هنا');
  if (btn) btn.click();
});
await wait(6000);
console.log('toast:', await p.evaluate(() => [...document.querySelectorAll('.pg-toast')].map((n) => n.textContent)));

const after = await p.evaluate(async () => {
  const plan = await (await fetch('/api/plan', { credentials: 'include' })).json();
  const boxes = (await (await fetch('/api/containers?pageSize=200', { credentials: 'include' })).json()).containers;
  const box = boxes.find((c) => c.id === new URLSearchParams(location.search).get('x'));
  return { waiting: plan.waiting, firstSuggestion: plan.suggestions[0]?.number };
});
console.log('after:', JSON.stringify(after));
await p.screenshot({ path: '/tmp/attention/plan-placed-light.png' });
await b.close();
