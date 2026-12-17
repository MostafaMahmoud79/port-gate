import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const OUT = process.argv[3] || '/tmp/broken';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const log = [];
page.on('pageerror', (e) => log.push('pageerror: ' + e.message.slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') log.push('console: ' + m.text().slice(0, 200)); });
page.on('response', (r) => { if (r.status() >= 400) log.push('http ' + r.status() + ' ' + r.url().replace(base, '')); });
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 60000 });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
for (const [name, path] of [['vessels', '/vessels'], ['warehouses', '/warehouses'], ['vessel-detail', '/vessels/VS-006'], ['warehouse-detail', '/warehouses/WH-001']]) {
  log.length = 0;
  await page.goto(base + path, { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1800));
  await page.screenshot({ path: OUT + '/' + name + '.png' });
  const text = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160));
  console.log('== ' + name, '| text:', text);
  console.log('   problems:', log.slice(0, 6).join(' || ') || 'none');
}
await browser.close();
