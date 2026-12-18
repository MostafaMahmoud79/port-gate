import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
p.on('console', (m) => console.log('console:', m.type(), m.text().slice(0, 200)));
p.on('pageerror', (e) => console.log('pageerror:', String(e).slice(0, 200)));
p.on('response', (r) => { if (r.url().includes('/api/repairs/') && r.url().includes('/bill')) console.log('bill response:', r.status()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto('http://127.0.0.1:3100/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto('http://127.0.0.1:3100/repairs', { waitUntil: 'networkidle2' });
await wait(3000);
await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة'); if (btn) btn.click(); });
await wait(800);
// does cancel work at all?
console.log('modal?', await p.evaluate(() => Boolean(document.querySelector('.pg-modal'))));
const rect = await p.evaluate(() => { const b = document.querySelector('.pg-modal-body .pg-btn-primary'); const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, top: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.className }; });
console.log('rect+hit:', JSON.stringify(rect));
await b.close();
