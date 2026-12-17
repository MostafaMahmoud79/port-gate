import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const OUT = process.argv[3] || '/tmp/map2d';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await wait(600);
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/map', { waitUntil: 'networkidle2' });
await wait(1200);

for (const theme of ['light', 'dark']) {
  const now = await page.evaluate(() => document.documentElement.dataset.theme || 'light');
  if (now !== theme) {
    await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button')];
      const t = btns.find((b) => (b.getAttribute('aria-label') || '').match(/ثيم|theme|وضع|mode/i)) || document.querySelector('.pg-icon-btn-soft');
      if (t) t.click();
    });
    await wait(900);
  }
  // drawn map
  const btns = await page.$$('.pg-map-zoom button');
  if (btns.length >= 2) { await btns[1].click(); await wait(900); }
  const frame = await page.$('.pg-map-frame');
  if (frame) await frame.screenshot({ path: OUT + '/drawn-' + theme + '.png' });
  const info = await page.evaluate(() => {
    const t = [...document.querySelectorAll('.pg-map-frame text')].map((n) => {
      const b = n.getBoundingClientRect();
      return { t: (n.textContent || '').slice(0, 20), box: [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)], font: n.getAttribute('font-size') };
    });
    return { theme: document.documentElement.dataset.theme, count: t.length, labels: t.filter((x) => x.font && Number(x.font) < 9.9) };
  });
  console.log(theme, JSON.stringify(info));
  // back to 3D so the next loop starts from a known state
  const btns2 = await page.$$('.pg-map-zoom button');
  if (btns2.length >= 2) { await btns2[0].click(); await wait(700); }
}
await browser.close();
