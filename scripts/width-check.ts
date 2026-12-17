import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3000';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.goto(base + '/login', { waitUntil: 'networkidle2' });
await page.type('input[type="email"]', 'manager@yard.demo');
await page.type('input[type="password"]', 'yard2026');
await page.evaluate(() => { const f = document.querySelector('form'); if (f instanceof HTMLFormElement) f.requestSubmit(); });
await page.waitForFunction(() => !location.pathname.includes('/login'));
const ids = await page.evaluate(async () => {
  const b = await fetch('/api/containers?pageSize=6').then((r) => r.json());
  const v = await fetch('/api/vessels').then((r) => r.json());
  return { box: (b.containers.find((c: { status: string }) => c.status === 'in_yard') ?? b.containers[0]).id, vessel: v.vessels[0].id };
});
const routes = ['/dashboard', '/containers', '/containers/' + ids.box, '/yard', '/gate', '/vessels', '/vessels/' + ids.vessel, '/people', '/reports', '/import', '/audit', '/settings', '/invoice/' + ids.box];
for (const route of routes) {
  await page.goto(base + route, { waitUntil: 'networkidle2' });
  await new Promise((r) => setTimeout(r, 350));
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  console.log((w > 392 ? 'WIDE ' : 'ok   ') + route + '  ' + w);
}
await browser.close();
