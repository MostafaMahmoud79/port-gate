import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/mapcard';
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.goto(base + '/login', { waitUntil: 'networkidle2' });
await page.type('input[type="email"]', 'manager@yard.demo');
await page.type('input[type="password"]', 'yard2026');
await page.evaluate(() => { const f = document.querySelector('form'); if (f instanceof HTMLFormElement) f.requestSubmit(); });
await page.waitForFunction(() => !location.pathname.includes('/login'));
await page.goto(base + '/map', { waitUntil: 'networkidle2' });
// 3D mode (default when webgl is there)
for (const ms of [600, 4000, 12000]) {
  await new Promise((r) => setTimeout(r, ms === 600 ? 600 : ms - 600));
  const el = await page.$('.pg-map3d-stage');
  if (el) await el.screenshot({ path: `${out}/3d-${ms}.png` });
  const labels = await page.evaluate(() => [...document.querySelectorAll('.pg-map3d-label')].map((n) => {
    const r = n.getBoundingClientRect();
    return { text: n.textContent, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), op: getComputedStyle(n).opacity };
  }));
  console.log('3d@' + ms, JSON.stringify(labels));
}
// 2D mode
const btns = await page.$$('.pg-map-zoom button');
if (btns.length >= 2) { await btns[1].click(); await new Promise((r) => setTimeout(r, 800)); }
const svg = await page.$('.pg-map-frame');
if (svg) { await svg.screenshot({ path: `${out}/2d.png` }); console.log('2d shot'); }
const texts = await page.evaluate(() => [...document.querySelectorAll('.pg-map-frame text')].map((n) => ({ t: n.textContent, x: n.getAttribute('x'), y: n.getAttribute('y'), anchor: n.getAttribute('text-anchor'), dir: n.getAttribute('direction') })));
console.log('2d texts', JSON.stringify(texts));
await browser.close();
