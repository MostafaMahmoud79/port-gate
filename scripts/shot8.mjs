import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2], OUT = process.argv[3]; mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
const shot = async (theme, tag, at) => {
  await p.evaluate((t) => localStorage.setItem('pg_theme', t), theme);
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const timeline = await p.evaluate((ms) => {
    const el = document.getElementById('pg-splash');
    if (!el) return { error: 'no splash' };
    const svg = el.querySelector('svg');
    const cs = getComputedStyle(el), ss = getComputedStyle(svg);
    const anims = [...el.getAnimations(), ...svg.getAnimations()];
    anims.forEach((a) => { a.currentTime = ms; a.pause(); });
    return { overlay: { delay: cs.animationDelay, dur: cs.animationDuration }, logo: { delay: ss.animationDelay, dur: ss.animationDuration }, anims: anims.length };
  }, at);
  await new Promise((r) => setTimeout(r, 120));
  await p.screenshot({ path: OUT + '/splash-' + tag + '.png' });
  return timeline;
};
const light = await shot('light', 'light', 460);
const dark = await shot('dark', 'dark', 460);
await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
const reduced = await shot('light', 'reduced', 60);
console.log(JSON.stringify({ light, dark, reduced }));
await b.close();
