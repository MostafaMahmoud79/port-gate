import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true });
await page.goto(base + '/', { waitUntil: 'networkidle2' });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/vessels', { waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 1200));
const info = await page.evaluate(() => {
  const tile = document.querySelector('.pg-tile');
  const actions = document.querySelector('.pg-tile-actions');
  const cs = (el) => el ? { display: getComputedStyle(el).display, textAlign: getComputedStyle(el).textAlign, gap: getComputedStyle(el).gap, flexWrap: getComputedStyle(el).flexWrap, justify: getComputedStyle(el).justifyContent, width: el.getBoundingClientRect().width } : null;
  const sheets = Array.from(document.styleSheets).map((s) => s.href || 'inline');
  return { tile: cs(tile), actions: cs(actions), sheets, childCount: actions ? actions.children.length : 0 };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
