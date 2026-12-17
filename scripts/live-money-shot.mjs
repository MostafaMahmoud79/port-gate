// The money screen as the live build serves it, at 390, both themes.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const out = process.argv[3] || '/downloads';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(600);
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/money', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(2200);
console.log('url', p.url());
console.log('title', await p.evaluate(() => document.querySelector('.pg-page-title')?.textContent));
console.log('kpis', await p.evaluate(() => [...document.querySelectorAll('.pg-kpi')].map((k) => k.textContent)));
console.log('prog', await p.evaluate(() => [...document.querySelectorAll('.pg-prog')].map((x) => ({ head: x.querySelector('.pg-prog-head').textContent, hint: (x.querySelector('.pg-prog-hint') || {}).textContent, fill: x.querySelector('.pg-prog-fill').style.width }))));
console.log('rows', await p.evaluate(() => [...document.querySelectorAll('.pg-rows li')].map((li) => li.textContent)));
await p.evaluate(() => { localStorage.setItem('pg_theme', 'light'); document.documentElement.dataset.theme = 'light'; });
await wait(500);
await p.screenshot({ path: out + '/live-money-390-light.png' });
await p.evaluate(() => { localStorage.setItem('pg_theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
await wait(700);
await p.screenshot({ path: out + '/live-money-390-dark.png' });
await b.close();
