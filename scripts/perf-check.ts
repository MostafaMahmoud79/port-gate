/* Measures the 3D map's frame rate on the deployed build at phone width with a
   4x CPU slowdown, which is what a mid-range phone feels like. */
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'https://port-gate-five.vercel.app';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await page.goto(base + '/login', { waitUntil: 'networkidle2', timeout: 60000 });
await page.type('input[type="email"]', 'manager@yard.demo');
await page.type('input[type="password"]', 'yard2026');
await page.evaluate(() => { const f = document.querySelector('form'); if (f instanceof HTMLFormElement) f.requestSubmit(); });
await page.waitForFunction(() => !location.pathname.includes('/login'), { timeout: 30000 });
const client = await page.createCDPSession();
await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await page.goto(base + '/map', { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForSelector('.pg-map3d-canvas', { timeout: 30000 });
await new Promise((r) => setTimeout(r, 6000));
const stats = await page.evaluate(() => {
  const stage = document.querySelector('.pg-map3d-stage') as HTMLElement | null;
  const canvas = document.querySelector('.pg-map3d-canvas') as HTMLCanvasElement | null;
  return { fps: stage ? Number(stage.dataset.fps || 0) : 0, w: canvas ? canvas.width : 0, h: canvas ? canvas.height : 0 };
});
await page.screenshot({ path: '/tmp/live/3d-throttled.png' });
await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
await page.screenshot({ path: '/tmp/live/3d-full.png', fullPage: true });
console.log(JSON.stringify(stats));
await browser.close();
