// The container's own page with its repairs, at 390 in both themes.
import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:3100';
const out = process.argv[3] || '/tmp/repairs';
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const theme = async (w) => { await p.evaluate((x) => { localStorage.setItem('pg_theme', x); document.documentElement.dataset.theme = x; }, w); await wait(500); };

await p.goto(base + '/', { waitUntil: 'networkidle2' });
await p.evaluate(async () => {
  await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) });
});
await p.goto(base + '/containers/CT-0064', { waitUntil: 'networkidle2' });
await wait(3500);
console.log('repair rows:', await p.evaluate(() => [...document.querySelectorAll('.pg-money-item')].map((n) => n.textContent.slice(0, 90))));
for (const w of ['light', 'dark']) {
  await theme(w);
  await p.evaluate(() => {
    const head = [...document.querySelectorAll('.pg-section-title, h2, h3')].find((n) => n.textContent.includes('الإصلاحات'));
    if (head) head.scrollIntoView({ block: 'start' });
  });
  await wait(600);
  await p.screenshot({ path: out + '/box-repairs-' + w + '.png' });
}
await b.close();
