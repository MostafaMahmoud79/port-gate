import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const OUT = process.argv[3] || '/tmp/n4';
mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)));
await page.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
const step = async (name, fn) => { try { await fn(); console.log('ok', name); } catch (e) { console.log('FAIL', name, String(e).slice(0, 160)); } };
let vid = null, cid = null;
await step('ids', async () => {
  await page.goto(base + '/', { waitUntil: 'networkidle2' }); await wait(1200);
  const d = await page.evaluate(async () => {
    const v = await (await fetch('/api/vessels')).json();
    const c = await (await fetch('/api/containers?limit=1')).json();
    const vl = Array.isArray(v) ? v : (v.vessels || v.items || []);
    const cl = Array.isArray(c) ? c : (c.containers || c.items || []);
    return { vid: vl[0] && (vl[0].id || vl[0].vesselId), cid: cl[0] && (cl[0].number || cl[0].id) };
  });
  vid = d.vid; cid = d.cid;
});
await step('containers-dark', async () => {
  await page.evaluate(() => { localStorage.setItem('pg-theme', 'dark'); document.documentElement.dataset.theme = 'dark'; });
  await page.goto(base + '/containers', { waitUntil: 'networkidle2' }); await wait(2200);
  await page.screenshot({ path: OUT + '/containers-dark.png' });
});
await step('vessel-dark', async () => {
  if (!vid) throw new Error('no vessel id');
  await page.goto(base + '/vessels/' + encodeURIComponent(vid), { waitUntil: 'networkidle2' }); await wait(3000);
  await page.screenshot({ path: OUT + '/vessel-dark.png' });
  await page.screenshot({ path: OUT + '/vessel-dark-full.png', fullPage: true });
});
await step('container-light', async () => {
  if (!cid) throw new Error('no container id');
  await page.evaluate(() => { localStorage.setItem('pg-theme', 'light'); document.documentElement.dataset.theme = 'light'; });
  await page.goto(base + '/containers/' + encodeURIComponent(cid), { waitUntil: 'networkidle2' }); await wait(2600);
  await page.screenshot({ path: OUT + '/container-light.png' });
  await page.screenshot({ path: OUT + '/container-light-full.png', fullPage: true });
});
console.log('vid', vid, 'cid', cid, '| errors', errs.slice(0, 3));
await browser.close();
