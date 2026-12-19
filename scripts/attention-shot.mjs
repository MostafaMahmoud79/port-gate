import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/attention';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (w) => { await p.evaluate((x) => { localStorage.setItem('pg_theme', x); document.documentElement.dataset.theme = x; }, w); await wait(500); };
await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });

const counts = await p.evaluate(async () => (await (await fetch('/api/alerts', { credentials: 'include' })).json()).counts);
console.log('counts:', JSON.stringify(counts));

await p.goto(base + '/alerts', { waitUntil: 'networkidle2' });
await wait(4000);
console.log('sections:', await p.evaluate(() => [...document.querySelectorAll('.pg-section-title, h2')].map((n) => n.textContent).slice(0, 8)));
console.log('rows:', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].slice(0, 5).map((n) => n.textContent.slice(0, 80))));
for (const w of ['light', 'dark']) { await theme(w); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: out + '/alerts-' + w + '.png' }); }

await p.goto(base + '/dashboard', { waitUntil: 'networkidle2' });
await wait(3500);
await theme('light');
await p.screenshot({ path: out + '/dashboard-light.png' });
console.log('bar:', await p.evaluate(() => document.querySelector('.pg-attention-bar')?.textContent));
await b.close();
