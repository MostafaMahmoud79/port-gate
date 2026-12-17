import puppeteer from 'puppeteer-core';
import { readFileSync, mkdirSync } from 'node:fs';
const svg = readFileSync('/home/sandbox/pg/web/public/icon.svg', 'utf8');
const OUT = '/downloads/logo';
mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage'] });
const p = await b.newPage();
await p.setViewport({ width: 1024, height: 1024, deviceScaleFactor: 1 });
await p.setContent(`<!doctype html><html><body style="margin:0;background:transparent">
<div id="wrap" style="width:1024px;height:1024px">${svg.replace('viewBox="0 0 512 512"', 'viewBox="0 0 512 512" width="1024" height="1024"')}</div>
</body></html>`, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 300));
const el = await p.$('#wrap');
await el.screenshot({ path: OUT + '/saha-logo-1024.png', omitBackground: true });
// also a white-background variant for video compositing
await p.evaluate(() => { document.body.style.background = '#ffffff'; });
await new Promise((r) => setTimeout(r, 150));
await el.screenshot({ path: OUT + '/saha-logo-1024-white.png' });
console.log('rendered');
await b.close();
