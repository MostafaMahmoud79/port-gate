// Two React buttons in the same dialog: the close cross and the language toggle.
// If neither responds, the dialog itself is dead to React; if they do, it is the
// confirm button or its handler.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
p.on('console', (m) => { if (m.type() === 'error') console.log('console-err:', m.text().slice(0, 200)); });

await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});
await p.goto(base + '/repairs', { waitUntil: 'networkidle2' });
await wait(3000);

const openBill = async () => {
  await p.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة');
    if (btn) btn.click();
  });
  await wait(700);
};

await openBill();
const x = await p.$('.pg-modal-x');
if (x) await x.click();
await wait(600);
console.log('cross closes the dialog:', await p.evaluate(() => !document.querySelector('.pg-modal')));

await openBill();
const lang = await p.$('.pg-modal-lang');
const before = await p.evaluate(() => document.documentElement.lang);
if (lang) await lang.click();
await wait(700);
console.log('lang button changes language:', before, '->', await p.evaluate(() => document.documentElement.lang));

// and the confirm button, with the network watched
p.on('response', async (r) => { if (r.url().includes('/bill')) console.log('bill response:', r.status(), (await r.text().catch(() => '')).slice(0, 220)); });
const confirm = await p.$('.pg-modal-body .pg-btn-primary');
if (confirm) await confirm.click();
await wait(1500);
console.log('after confirm — modal open:', await p.evaluate(() => Boolean(document.querySelector('.pg-modal'))),
  '| error:', await p.evaluate(() => document.querySelector('.pg-form-error')?.textContent || null),
  '| toasts:', await p.evaluate(() => [...document.querySelectorAll('.pg-toast')].map((n) => n.textContent)));
await b.close();
