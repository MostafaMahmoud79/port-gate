// Renders the link preview as a chat app shows it, from the real image and the
// real title and description the deployed page serves.
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const image = '/home/sandbox/pg/web/public/og-saha-v2.png';
const html = `<!doctype html>
<html><head><meta charset="utf-8" />
<style>
  @font-face { font-family: Plex; font-weight: 400; src: url('file:///home/sandbox/pg/web/public/fonts/plex-arabic-400.woff2') format('woff2'); }
  @font-face { font-family: Plex; font-weight: 600; src: url('file:///home/sandbox/pg/web/public/fonts/plex-arabic-600.woff2') format('woff2'); }
  * { box-sizing: border-box; margin: 0; }
  body { width: 760px; background: #e7ebe9; font-family: Plex, system-ui, sans-serif; padding: 28px; }
  .bubble { background: #fff; border-radius: 14px; overflow: hidden; box-shadow: 0 1px 2px rgba(0,0,0,.12); width: 520px; }
  .shot { width: 100%; display: block; }
  .meta { padding: 12px 14px 14px; }
  .title { font-size: 15px; font-weight: 600; color: #111b21; }
  .desc { font-size: 13px; color: #667781; margin-top: 4px; line-height: 1.5; }
  .url { font-size: 12px; color: #8696a0; margin-top: 6px; direction: ltr; text-align: right; }
  .caption { font-size: 13.5px; color: #111b21; margin-top: 10px; line-height: 1.5; }
</style></head>
<body>
  <div class="bubble">
    <img class="shot" src="file://${image}" />
    <div class="meta">
      <div class="title">ساحة — إدارة ساحة الحاويات</div>
      <div class="desc">ساحة حاويات: المراكب والبيانات، ملف كل حاوية، ساعة التخزين والتعريفة، البوابة والإفراج، فواتير عربية، والأفراد.</div>
      <div class="url">port-gate-five.vercel.app</div>
    </div>
  </div>
  <div class="caption">هكذا تظهر البطاقة في الشات</div>
</body></html>`;
writeFileSync('/tmp/og/preview.html', html, 'utf8');

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.setViewport({ width: 760, height: 560, deviceScaleFactor: 2 });
await page.goto('file:///tmp/og/preview.html', { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
await new Promise((r) => setTimeout(r, 400));
const el = await page.$('.bubble');
if (el) await el.screenshot({ path: '/downloads/og-preview-card.png' });
await browser.close();
console.log('preview card written');
