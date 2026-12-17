/* Proves where messages appear: one success and one failure, at phone width. */
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:3000';
const out = process.argv[3] || '/tmp/shots';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.goto(base + '/login', { waitUntil: 'networkidle2' });
await page.type('input[type="email"]', 'manager@yard.demo');
await page.type('input[type="password"]', 'yard2026');
await page.evaluate(() => { const f = document.querySelector('form'); if (f instanceof HTMLFormElement) f.requestSubmit(); });
await page.waitForFunction(() => !location.pathname.includes('/login'));

const measure = () => page.evaluate(() => {
  const nav = document.querySelector('.pg-quick-tabs');
  const navTop = nav ? Math.round(nav.getBoundingClientRect().top) : window.innerHeight;
  return Array.from(document.querySelectorAll('.pg-toast')).map((el) => {
    const r = el.getBoundingClientRect();
    return { text: (el.textContent || '').trim().slice(0, 90), top: Math.round(r.top), bottom: Math.round(r.bottom), navTop, coversNav: r.bottom > navTop };
  });
});

// success: saving your own details
await page.goto(base + '/settings', { waitUntil: 'networkidle2' });
await page.waitForSelector('form.pg-form');
await page.evaluate(() => {
  const forms = Array.from(document.querySelectorAll('form.pg-form'));
  const account = forms[1];
  if (account instanceof HTMLFormElement) account.requestSubmit();
});
await page.waitForSelector('.pg-toast', { timeout: 15000 });
await new Promise((r) => setTimeout(r, 250));
const success = await measure();
await page.screenshot({ path: out + '/toast-success.png' });

// failure: the wrong current password, twice, so both messages stack
await page.evaluate(() => {
  const forms = Array.from(document.querySelectorAll('form.pg-form'));
  const password = forms[2];
  if (!(password instanceof HTMLFormElement)) return;
  const inputs = Array.from(password.querySelectorAll('input'));
  if (inputs[0] instanceof HTMLInputElement) { inputs[0].value = 'notmypassword'; inputs[0].dispatchEvent(new Event('input', { bubbles: true })); }
  if (inputs[1] instanceof HTMLInputElement) { inputs[1].value = 'brandnewpass1'; inputs[1].dispatchEvent(new Event('input', { bubbles: true })); }
  password.requestSubmit();
});
await new Promise((r) => setTimeout(r, 1200));
const failure = await measure();
await page.screenshot({ path: out + '/toast-error.png' });

console.log(JSON.stringify({ success, failure }, null, 1));
await browser.close();
