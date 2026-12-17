// Builds the link-preview card: 1200x630, the current Saha mark on the brand
// background, the name and one short line, legible at thumbnail size.
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const root = '/home/sandbox/pg';
const svg = readFileSync(root + '/web/public/icon.svg', 'utf8');
const fontDir = 'file://' + root + '/web/public/fonts/';
mkdirSync('/tmp/og', { recursive: true });

const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8" />
<style>
  @font-face { font-family: Plex; font-weight: 400; src: url('${fontDir}plex-arabic-400.woff2') format('woff2'); }
  @font-face { font-family: Plex; font-weight: 500; src: url('${fontDir}plex-arabic-500.woff2') format('woff2'); }
  @font-face { font-family: Plex; font-weight: 600; src: url('${fontDir}plex-arabic-600.woff2') format('woff2'); }
  @font-face { font-family: Plex; font-weight: 700; src: url('${fontDir}plex-arabic-700.woff2') format('woff2'); }
  * { box-sizing: border-box; margin: 0; }
  html, body { width: 1200px; height: 630px; overflow: hidden; }
  body {
    font-family: Plex, system-ui, sans-serif;
    background: radial-gradient(1100px 760px at 88% -18%, #1d74ae 0%, #0d4472 42%, #072944 100%);
    color: #f2f8fd; position: relative;
  }
  /* the yard drawn faint on the empty side: stacks on a quay under a crane */
  .yard { position: absolute; left: -30px; bottom: -10px; width: 540px; height: 320px; opacity: .22; }
  .glow { position: absolute; right: -160px; top: -180px; width: 700px; height: 700px;
    background: radial-gradient(circle, rgba(232,201,106,.18) 0%, rgba(232,201,106,0) 62%); }
  .wrap { position: absolute; inset-inline-start: 84px; top: 50%; transform: translateY(-50%);
    display: flex; flex-direction: column; align-items: flex-start; gap: 20px; max-width: 660px; }
  .mark { width: 172px; height: 172px; border-radius: 34px;
    box-shadow: 0 0 0 1px rgba(255,255,255,.16), 0 22px 50px rgba(2, 12, 22, .5); }
  .mark svg { width: 100%; height: 100%; display: block; border-radius: 34px; }
  .name { font-size: 140px; font-weight: 700; line-height: 1.18; letter-spacing: -1px; margin-top: 2px; }
  .rule { width: 132px; height: 7px; border-radius: 4px; background: #e8c96a; margin-top: 4px; }
  .tag { font-size: 46px; font-weight: 500; color: #d3e6f7; line-height: 1.25; }
  .foot { position: absolute; inset-inline-start: 84px; bottom: 44px; font-size: 28px; font-weight: 600; color: #e8c96a; letter-spacing: .2px; }
</style></head>
<body>
  <div class="glow"></div>
  <svg class="yard" viewBox="0 0 560 330" aria-hidden="true">
    <g fill="#8fc4e0">
      <rect x="30" y="252" width="92" height="36" rx="4" /><rect x="128" y="252" width="92" height="36" rx="4" />
      <rect x="226" y="252" width="92" height="36" rx="4" /><rect x="324" y="252" width="92" height="36" rx="4" />
      <rect x="79" y="212" width="92" height="36" rx="4" /><rect x="177" y="212" width="92" height="36" rx="4" />
      <rect x="275" y="212" width="92" height="36" rx="4" />
      <rect x="128" y="172" width="92" height="36" rx="4" /><rect x="226" y="172" width="92" height="36" rx="4" />
      <rect x="0" y="292" width="560" height="38" />
    </g>
    <g stroke="#e8c96a" stroke-width="10" fill="none" stroke-linecap="square">
      <path d="M462 292V104h96" /><path d="M430 292h64" /><path d="M508 104v46" />
    </g>
  </svg>
  <div class="wrap">
    <div class="mark">${svg.replace('<svg ', '<svg preserveAspectRatio="xMidYMid meet" ')}</div>
    <div class="name">ساحة</div>
    <div class="rule"></div>
    <div class="tag">إدارة ساحة الحاويات</div>
  </div>
  <div class="foot">البوابة · ساعة التخزين · الفواتير</div>
</body></html>`;

writeFileSync('/tmp/og/og.html', html, 'utf8');

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files']
});
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.goto('file:///tmp/og/og.html', { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: root + '/web/public/og-saha-v2.png' });
await page.screenshot({ path: '/downloads/og-saha-v2.png' });
await browser.close();
console.log('wrote og-saha-v2.png');
