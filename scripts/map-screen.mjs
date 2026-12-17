// The map screen as the user sees it: 390x844, light, drawn map, no chrome.
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/downloads/map-screen-390-light.png';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await wait(700);
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/map', { waitUntil: 'networkidle2' });
await wait(1400);
// light theme, whatever the profile was set to
await page.evaluate(() => { localStorage.setItem('pg_theme', 'light'); document.documentElement.dataset.theme = 'light'; document.documentElement.style.colorScheme = 'light'; });
await wait(400);
// the drawn map, where the two vessel cards and the berths are
const btns = await page.$$('.pg-map-zoom button');
if (btns.length >= 2) { await btns[1].click(); await wait(1000); }
// a dismissible install prompt is not part of the screen being captured
await page.evaluate(() => {
  const btn = document.querySelector('.pg-install-row button, .pg-install-bar button');
  if (btn) btn.click();
});
await wait(500);
// frame the map card the way the beat does: the card at the top, under the header
await page.evaluate(() => {
  const frame = document.querySelector('.pg-map-frame');
  const head = document.querySelector('.pg-topbar');
  if (!frame) return;
  const top = frame.getBoundingClientRect().top + window.scrollY;
  window.scrollTo(0, Math.max(0, top));
});
await wait(500);
await page.screenshot({ path: out });
console.log('shot', out, await page.evaluate(() => [document.documentElement.scrollWidth, window.innerHeight, document.documentElement.dataset.theme]));
await browser.close();
