import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
const base = process.argv[2], OUT = process.argv[3]; mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await p.goto(base + '/', { waitUntil: 'networkidle2', timeout: 45000 });
await p.evaluate(async () => { await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: 'manager@yard.demo', password: 'yard2026' }) }); });
const run = async (theme) => {
  await p.evaluate((t) => localStorage.setItem('pg_theme', t), theme);
  await p.goto(base + '/', { waitUntil: 'networkidle2' }); await wait(1800);
  await p.click('.pg-bell button'); await wait(800);
  const rows = await p.evaluate(() => [...document.querySelectorAll('.pg-notif-item')].map((li) => ({
    kind: li.className.replace('pg-notif-item is-', '').replace(' is-read', ''),
    icon: li.querySelector('.pg-notif-icon svg')?.getAttribute('class') || '',
    lead: li.querySelector('.pg-notif-lead')?.textContent || '',
    sub: li.querySelector('.pg-notif-sub')?.textContent || '',
    meta: li.querySelector('.pg-notif-meta')?.textContent || ''
  })));
  // scroll to the bottom so the sheet's lower edge is in the picture
  const geo = await p.evaluate(() => {
    const list = document.querySelector('.pg-notif-list'); const sheet = document.querySelector('.pg-notif');
    const items0 = [...list.querySelectorAll('.pg-notif-item')];
    const max = list.scrollHeight - list.clientHeight;
    const base = list.getBoundingClientRect().top - list.scrollTop;
    const tops = items0.map((el) => Math.round(el.getBoundingClientRect().top - base));
    const start = tops.filter((t) => t <= max).pop() ?? 0;
    list.scrollTop = Math.max(0, start - 6);
    const items = [...list.querySelectorAll('.pg-notif-item')];
    const last = items[items.length - 1].getBoundingClientRect();
    const lr = list.getBoundingClientRect(); const sr = sheet.getBoundingClientRect();
    return { lastBottom: Math.round(last.bottom), listBottom: Math.round(lr.bottom), sheetBottom: Math.round(sr.bottom), scrollTop: Math.round(list.scrollTop), scrollH: list.scrollHeight, clientH: list.clientHeight };
  });
  await wait(500);
  await p.screenshot({ path: OUT + '/sheet-' + theme + '.png' });
  await p.keyboard.press('Escape'); await wait(300);
  return { geo, rows };
};
const light = await run('light');
const dark = await run('dark');
console.log(JSON.stringify({ lightGeo: light.geo, darkGeo: dark.geo }));
console.log(JSON.stringify(light.rows, null, 0));
await b.close();
