import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--force-device-scale-factor=1'] });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.goto('http://localhost:3100/og.html', { waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: '/tmp/og.png' });
await browser.close();
console.log('og written');
