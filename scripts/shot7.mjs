import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2], OUT = process.argv[3]; mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
const run = async (theme, tag) => {
  await p.evaluate((t) => localStorage.setItem('pg_theme', t), theme);
  const t0 = Date.now();
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await wait(240);
  await p.screenshot({ path: OUT + '/splash-' + tag + '-mid.png' });
  const info = await p.evaluate(() => new Promise((res) => {
    const started = performance.now();
    const tick = () => {
      const el = document.getElementById('pg-splash');
      const hidden = !el || getComputedStyle(el).visibility === 'hidden' || Number(getComputedStyle(el).opacity) === 0;
      if (hidden) return res({ hiddenAtMs: Math.round(performance.now()), nodeGone: !el, rootChildren: document.getElementById('root').children.length });
      if (performance.now() - started > 3000) return res({ goneAtMs: null, rootChildren: document.getElementById('root').children.length });
      requestAnimationFrame(tick);
    };
    tick();
  }));
  await wait(200);
  await p.screenshot({ path: OUT + '/splash-' + tag + '-after.png' });
  return { tag, wallMs: Date.now() - t0, ...info };
};
const light = await run('light', 'light');
const dark = await run('dark', 'dark');
await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
const reduced = await run('light', 'reduced');
console.log(JSON.stringify({ light, dark, reduced }));
await b.close();
