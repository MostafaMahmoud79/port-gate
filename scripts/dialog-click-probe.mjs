// Does a click inside a dialog reach its handler? Answer it with evidence, not a guess:
// listen on the document, click with CDP, and report what the page saw.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});
await p.goto(base + '/repairs', { waitUntil: 'networkidle2' });
await wait(3000);

// open the bill dialog the way a person does
await p.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'حمّلها على الفاتورة');
  if (btn) btn.click();
});
await wait(800);

// record every click the document sees, before and inside the dialog
await p.evaluate(() => {
  window.__clicks = [];
  document.addEventListener('click', (e) => {
    const t = e.target;
    window.__clicks.push({ cls: t.className, tag: t.tagName, text: (t.textContent || '').slice(0, 24), trusted: e.isTrusted });
  }, true);
});

console.log('root inert:', await p.evaluate(() => document.getElementById('root')?.hasAttribute('inert')));
console.log('host parent:', await p.evaluate(() => document.querySelector('.pg-backdrop')?.parentElement?.tagName + '#' + document.querySelector('.pg-backdrop')?.parentElement?.id));
console.log('button state:', await p.evaluate(() => {
  const btn = document.querySelector('.pg-modal-body .pg-btn-primary');
  if (!btn) return 'missing';
  const cs = getComputedStyle(btn);
  return { disabled: btn.disabled, pointerEvents: cs.pointerEvents, visibility: cs.visibility, opacity: cs.opacity, rects: btn.getClientRects().length };
}));

// a real CDP click on the button, exactly where a finger would land
const handle = await p.$('.pg-modal-body .pg-btn-primary');
if (handle) await handle.click();
await wait(1500);
console.log('clicks seen:', JSON.stringify(await p.evaluate(() => window.__clicks)));
console.log('modal still open:', await p.evaluate(() => Boolean(document.querySelector('.pg-modal'))));
console.log('form error:', await p.evaluate(() => document.querySelector('.pg-form-error')?.textContent || null));
console.log('toasts:', await p.evaluate(() => [...document.querySelectorAll('.pg-toast')].map((n) => n.textContent)));
await b.close();
