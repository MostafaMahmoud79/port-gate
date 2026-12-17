import puppeteer from 'puppeteer-core';
for (const args of [
  ['--no-sandbox'],
  ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
]) {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args });
  const page = await browser.newPage();
  const ok = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!gl) return 'none';
    return (gl as WebGLRenderingContext).getParameter((gl as WebGLRenderingContext).VERSION);
  });
  console.log(JSON.stringify(args), '=>', ok);
  await browser.close();
}
