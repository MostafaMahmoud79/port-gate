import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const log = [];
page.on('pageerror', (e) => log.push('pageerror: ' + e.message));
page.on('console', (m) => log.push(m.type() + ': ' + m.text().slice(0, 200)));
await page.goto(base + '/', { waitUntil: 'networkidle2' });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
await page.goto(base + '/map', { waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 1500));
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find((x) => (x.textContent || '').includes('مجسم')); if (b) b.click(); });
await new Promise((r) => setTimeout(r, 4000));
const info = await page.evaluate(() => {
  const cs = Array.from(document.querySelectorAll('canvas'));
  return {
    canvases: cs.map((c) => ({ w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, display: getComputedStyle(c).display, opacity: getComputedStyle(c).opacity })),
    hostFps: document.querySelector('[data-fps]')?.getAttribute('data-fps') ?? null,
    badge: document.querySelector('.pg-map3d-badge')?.textContent ?? null
  };
});
console.log(JSON.stringify(info));
console.log(log.slice(0, 12).join('\n'));
await browser.close();
