import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const launch = process.env.RESONANCE_CHROMIUM ? { executablePath: process.env.RESONANCE_CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {};
const browser = await chromium.launch(launch);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const names = [
  ['silk-ink', 'Silk Ink'], ['bulb-relic', 'Bulb Relic'], ['star-swarm', 'Star Swarm'], ['mirror-mandala', 'Mirror Mandala'],
  ['light-tunnel', 'Light Tunnel'], ['reaction-bloom', 'Reaction Bloom'], ['image-trip', 'Image Trip'], ['wave-lab', 'Wave Lab'],
];
await mkdir('public/scenes', { recursive: true });
page.on('pageerror', error => console.error(error));
try {
  await page.goto(process.env.RESONANCE_URL ?? 'http://127.0.0.1:3000/');
  await page.locator('.visual-surface').waitFor();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).waitFor();
  for (const [id, name] of names) {
    await page.locator('.scene-list').getByRole('button', { name: new RegExp('^' + name) }).click();
    await page.waitForTimeout(id === 'reaction-bloom' ? 3300 : 1000);
    if (await page.locator('.graphics-error').count()) throw new Error(await page.locator('.graphics-error').innerText());
    const source = await page.locator('.visual-surface').evaluate(canvas => {
      const thumbnail = document.createElement('canvas');
      thumbnail.width = 352;
      thumbnail.height = 198;
      thumbnail.getContext('2d').drawImage(canvas, 0, 0, 352, 198);
      return thumbnail.toDataURL('image/webp', .88).split(',')[1];
    });
    await writeFile('public/scenes/' + id + '.webp', Buffer.from(source, 'base64'));
    console.log('Rendered ' + name);
  }
  await page.locator('.scene-list').getByRole('button', { name: /^Silk Ink/ }).click();
  if (process.env.RESONANCE_SCREENSHOT) {
    await page.waitForTimeout(330);
    await page.reload();
    await page.waitForTimeout(1400);
    await page.screenshot({ path: process.env.RESONANCE_SCREENSHOT });
  }
} finally {
  await browser.close();
}
