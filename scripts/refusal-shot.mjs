// The refusal the desk actually sees: a finished repair on a box with no invoice.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/repairs';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await p.goto(base + '/repairs', { waitUntil: 'networkidle2', timeout: 60000 });
await wait(3200);
await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة'); if (btn) btn.click(); });
await wait(900);
console.log('buttons:', await p.evaluate(() => [...document.querySelectorAll('.pg-modal-body button')].map((b) => b.textContent.trim() + (b.disabled ? ' [disabled]' : ''))));
const box = await p.evaluate(() => { const b = [...document.querySelectorAll('.pg-modal-body button')].find((x) => x.textContent.trim().includes('حمّلها')); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
if (box) await p.mouse.click(box.x, box.y);
await wait(1600);
console.log('toast:', await p.evaluate(() => [...document.querySelectorAll('.pg-toast')].map((n) => n.textContent)));
console.log('still open:', await p.evaluate(() => Boolean(document.querySelector('.pg-modal'))));
await p.screenshot({ path: out + '/refused-light.png' });
await p.evaluate(() => { localStorage.setItem('pg_theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
await wait(600);
await p.screenshot({ path: out + '/refused-dark.png' });
await b.close();
