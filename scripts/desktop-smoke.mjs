import { _electron as electron, expect } from '@playwright/test';

const packaged = process.env.RESONANCE_DESKTOP_BINARY;
const headless = process.env.RESONANCE_DESKTOP_HEADLESS === '1';
const args = [
  ...(headless ? ['--headless', '--ozone-platform=headless', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []),
  ...(!packaged ? ['.'] : []),
];
const app = await electron.launch({ executablePath: packaged, args, timeout: 45_000 });
try {
  const page = await app.firstWindow();
  page.on('console', entry => {
    if (entry.type() === 'error') console.error(entry.text());
  });
  page.on('pageerror', error => console.error(error));
  await expect(page.getByRole('heading', { name: 'Live preview' })).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.graphics-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show diagnostics' }).click();
  await expect(page.locator('.diagnostics')).toContainText(/[1-9]\d{3,5} Hz/);
  await expect.poll(async () => Number((await page.locator('.diagnostics').innerText()).match(/(\d+) onsets/)?.[1] ?? 0),
    { timeout: 15_000 }).toBeGreaterThan(0);
  console.log('Desktop launch, WebGL canvas and worklet playback passed.');
} finally {
  await app.close();
}
