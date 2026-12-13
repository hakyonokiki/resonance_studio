import { chromium } from '@playwright/test';

const browser = await chromium.launch({
  executablePath: process.env.RESONANCE_CHROMIUM,
  args: process.env.RESONANCE_SOFTWARE_GPU ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
});
const names = ['Silk Ink', 'Bulb Relic', 'Star Swarm', 'Mirror Mandala', 'Light Tunnel',
  'Reaction Bloom', 'Image Trip', 'Wave Lab'];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
try {
  await page.addInitScript(() => localStorage.setItem('resonance.preferences', JSON.stringify({
    quality: 'High', diagnostics: true, acknowledged: true,
  })));
  await page.goto(process.env.RESONANCE_URL ?? 'http://127.0.0.1:3000/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unreported WebGL2 renderer';
  });
  console.log(renderer);
  for (const name of names) {
    await page.locator('.scene-list').getByRole('button', { name: new RegExp('^' + name) }).click();
    await page.waitForTimeout(5400);
    if (await page.locator('.graphics-error').count()) throw new Error(await page.locator('.graphics-error').innerText());
    const [fps, stats] = (await page.locator('.diagnostics').innerText()).split('\n');
    console.log(name + ' | ' + fps + ' | ' + stats);
  }
} finally {
  await browser.close();
}
