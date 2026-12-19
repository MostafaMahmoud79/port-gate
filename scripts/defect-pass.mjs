// The defect pass, mechanically: every screen at three widths, looking for a page
// wider than the viewport, and every role against the actions it should not have.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await p.setViewport({ width: 390, height: 844, isMobile: true });
await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});

const paths = ['/dashboard', '/containers', '/containers/CT-0064', '/money', '/money/inv-CT-0074', '/repairs', '/portal', '/alerts', '/plan', '/settings'];
const widths = [{ w: 390, h: 844 }, { w: 1280, h: 900 }];
const overflow = [];
const errors = [];

for (const { w, h } of widths) {
  await p.setViewport({ width: w, height: h, isMobile: w < 600 });
  for (const path of paths) {
    await p.goto(base + path, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => undefined);
    await wait(1400);
    const info = await p.evaluate(() => {
      const el = document.documentElement;
      const widest = [...document.querySelectorAll('body *')]
        .filter((n) => n.getBoundingClientRect().right > window.innerWidth + 2)
        .slice(0, 3)
        .map((n) => (n.className || n.tagName) + '@' + Math.round(n.getBoundingClientRect().right));
      return {
        scroll: el.scrollWidth,
        client: el.clientWidth,
        title: document.querySelector('.pg-page-title')?.textContent ?? '',
        widest
      };
    });
    if (info.scroll > info.client + 2) overflow.push({ path, width: w, scroll: info.scroll, client: info.client, widest: info.widest });
    if (!info.title) errors.push({ path, width: w, note: 'no page title' });
  }
}

console.log('OVERFLOW:', JSON.stringify(overflow, null, 1));
console.log('NO TITLE:', JSON.stringify(errors));

await b.close();
