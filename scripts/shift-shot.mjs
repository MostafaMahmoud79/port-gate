import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto('http://127.0.0.1:3100/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto('http://127.0.0.1:3100/dashboard', { waitUntil: 'networkidle2' });
await wait(2500);
// client-side navigation to /shift, the way the money screen does it
await p.evaluate(() => { history.pushState({}, '', '/shift'); window.dispatchEvent(new PopStateEvent('popstate')); });
await wait(3000);
console.log('title:', await p.evaluate(() => document.querySelector('.pg-page-title')?.textContent));
await p.screenshot({ path: '/tmp/shift/shift-390.png' });
const labels = await p.evaluate(() => [...document.querySelectorAll('button')].map((x) => (x.textContent || '').trim()).filter(Boolean).slice(0, 12));
console.log('buttons:', JSON.stringify(labels));
await b.close();
