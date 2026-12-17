import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
const log = [];
page.on('pageerror', (e) => log.push('ERR ' + e.message.slice(0, 120)));
page.on('console', (m) => { if (m.type() === 'error') log.push('CON ' + m.text().slice(0, 120)); });
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
const routes = ['/', '/containers', '/map', '/gate', '/yard', '/vessels', '/vessels/VS-006', '/warehouses', '/warehouses/WH-001', '/people', '/reports', '/import', '/audit', '/settings'];
for (const r of routes) {
  log.length = 0;
  await page.goto(base + r, { waitUntil: 'networkidle2', timeout: 45000 });
  await new Promise((ok) => setTimeout(ok, 1200));
  const info = await page.evaluate(() => {
    const body = document.body;
    const over = document.documentElement.scrollWidth > window.innerWidth + 2;
    const text = (body.innerText || '').replace(/\s+/g, ' ').trim();
    return { chars: text.length, over, head: text.slice(0, 70) };
  });
  console.log(r.padEnd(22), 'chars=' + String(info.chars).padStart(5), info.over ? 'OVERFLOW' : 'ok      ', (log[0] || '').slice(0, 90) || '—');
}
await browser.close();
