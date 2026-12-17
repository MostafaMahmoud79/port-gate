import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const OUT = process.argv[3] || '/tmp/shot';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const problems: string[] = [];
page.on('pageerror', (e) => problems.push('pageerror ' + String(e).slice(0, 140)));
page.on('console', (m) => { if (m.type() === 'error') problems.push('console ' + m.text().slice(0, 140)); });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include',
    body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});
const shots: [string, string][] = [['dashboard', '/'], ['mapdrawn', '/map'], ['vessels', '/vessels'], ['vessel', '/vessels/VS-006'], ['reports', '/reports']];
for (const [name, path] of shots) {
  await page.goto(base + path, { waitUntil: 'networkidle2', timeout: 45000 });
  await wait(1600);
  await page.screenshot({ path: OUT + '/' + name + '.png' });
  await page.screenshot({ path: OUT + '/full-' + name + '.png', fullPage: true });
  console.log('shot', name);
}
const id = await page.evaluate(async () => {
  const r = await fetch('/api/containers?status=in_yard', { credentials: 'include' });
  const d = await r.json();
  return d.containers?.[0]?.id ?? '';
});
if (id) {
  await page.goto(base + '/containers/' + encodeURIComponent(id), { waitUntil: 'networkidle2', timeout: 45000 });
  await wait(1400);
  await page.screenshot({ path: OUT + '/container.png' });
  await page.screenshot({ path: OUT + '/full-container.png', fullPage: true });
  console.log('shot container', id);
}
console.log('problems', problems.slice(0, 8));
await browser.close();
