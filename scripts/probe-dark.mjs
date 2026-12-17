import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://127.0.0.1:3100';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844 });
const reqs = [];
page.on('requestfailed', (r) => reqs.push('FAILED ' + r.url().slice(-60)));
page.on('response', (r) => { if (r.url().includes('.css')) reqs.push(r.status() + ' ' + r.url().slice(-60)); });
await page.goto(base + '/', { waitUntil: 'networkidle2' });
await page.click('.pg-icon-btn-soft');
await new Promise((r) => setTimeout(r, 1500));
const info = await page.evaluate(() => {
  const input = document.querySelector('.pg-input');
  const cs = input ? getComputedStyle(input) : null;
  return {
    theme: document.documentElement.dataset.theme,
    sheets: Array.from(document.styleSheets).map((s) => s.href ? s.href.split('/').pop() : 'inline'),
    bg: cs ? cs.backgroundColor : null,
    color: cs ? cs.color : null,
    rules: (() => {
      const out = [];
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          for (const rule of Array.from(sheet.cssRules)) {
            if (rule.selectorText && rule.selectorText.includes('pg-input') && rule.style && rule.style.backgroundColor) out.push(sheet.href ? sheet.href.split('/').pop() + ' → ' + rule.selectorText : rule.selectorText);
          }
        } catch { out.push('unreadable sheet'); }
      }
      return out.slice(0, 8);
    })()
  };
});
console.log(JSON.stringify(info, null, 1));
console.log(reqs.slice(0, 6).join('\n'));
await browser.close();
