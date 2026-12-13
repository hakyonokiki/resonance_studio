import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('resonance.preferences', JSON.stringify({ quality: 'Low', acknowledged: true }));
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Live preview' })).toBeVisible();
  await expect(page.locator('.graphics-error')).toHaveCount(0);
});

function pixels(page: Page) {
  return page.locator('.visual-surface').evaluate((canvas: HTMLCanvasElement) => {
    const sample = document.createElement('canvas');
    sample.width = 32;
    sample.height = 18;
    const context = sample.getContext('2d')!;
    context.drawImage(canvas, 0, 0, 32, 18);
    const data = context.getImageData(0, 0, 32, 18).data;
    let sum = 0;
    for (let index = 0; index < data.length; index += 4) {
      sum += data[index] + data[index + 1] + data[index + 2];
    }
    return sum;
  });
}

test('renders eight distinct scenes, supports keyboard navigation and filters', async ({ page }) => {
  const names = ['Silk Ink', 'Bulb Relic', 'Star Swarm', 'Mirror Mandala', 'Light Tunnel',
    'Reaction Bloom', 'Image Trip', 'Wave Lab'];
  const signatures = new Set<number>();
  for (const name of names) {
    await page.locator('.scene-list').getByRole('button', { name: new RegExp('^' + name) }).click();
    await expect(page.locator('canvas.visual-surface')).toHaveAttribute('aria-label', name + ' visual output');
    await page.waitForTimeout(330);
    await expect(page.locator('.graphics-error')).toHaveCount(0);
    const sum = await pixels(page);
    expect(sum).toBeGreaterThan(450);
    signatures.add(Math.round(sum / 60));
  }
  expect(signatures.size).toBeGreaterThanOrEqual(7);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.scene-summary h2')).toHaveText('Silk Ink');
  await page.getByRole('button', { name: 'Scenes', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search' }).fill('mandala');
  await expect(page.locator('.scene-grid button')).toHaveCount(1);
  await page.getByRole('button', { name: /Mirror Mandala Geometric/ }).last().click();
  await expect(page.locator('.scene-summary h2')).toHaveText('Mirror Mandala');
});

test('plays decoded PCM, changes the live render and saves a portrait still', async ({ page }) => {
  await page.getByRole('button', { name: 'Show diagnostics' }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.locator('.diagnostics')).toContainText(/[1-9]\d{3,5} Hz/);
  await expect.poll(async () => Number((await page.locator('.diagnostics').innerText()).match(/(\d+) onsets/)?.[1] ?? 0))
    .toBeGreaterThan(0);
  await page.getByRole('combobox', { name: 'Aspect ratio' }).selectOption('9:16');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save still' }).click()]);
  const png = await readFile((await file.path())!);
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1920);
  expect(png.length).toBeGreaterThan(20000);
  await page.getByRole('button', { name: 'Panic blackout' }).click();
  await expect.poll(() => pixels(page)).toBe(0);
});

test('loads a local image, derives a palette, and persists a saved preset', async ({ page }) => {
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#9c3064"/><circle cx="50" cy="50" r="30" fill="#77ebd6"/></svg>';
  await page.locator('input[accept^="image/*,video"]').setInputFiles({
    name: 'owned-shapes.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(image),
  });
  await expect(page.locator('.scene-image').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Extract palette' })).toBeVisible();
  await page.getByRole('button', { name: 'Extract palette' }).click();
  await expect(page.getByRole('button', { name: 'Open palette browser' })).toHaveText('Extracted palette');
  await page.getByRole('button', { name: 'Presets', exact: true }).click();
  await page.getByRole('textbox', { name: 'Enter a preset name' }).fill('Saved from media');
  await page.getByRole('button', { name: 'Save preset', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved from media', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Presets', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved from media', exact: true })).toBeVisible();
});

test('opens a clean output window driven by the canvas stream', async ({ page }) => {
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Open clean output' }).click()]);
  await expect(popup.locator('video')).toBeVisible();
  await expect.poll(() => popup.locator('video').evaluate((video: HTMLVideoElement) => video.videoWidth)).toBeGreaterThan(0);
  await expect(popup.locator('button')).toHaveCount(0);
  await popup.close();
});

test('records video and audio in a WebM without UI', async ({ page }, testInfo) => {
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await page.getByRole('button', { name: 'Start recording' }).click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await page.waitForTimeout(2100);
  const [video] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Stop recording' }).click()]);
  const filename = testInfo.outputPath('studio.webm');
  await video.saveAs(filename);
  const webm = await readFile(filename);
  expect(webm.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  expect(webm.includes('A_OPUS')).toBe(true);
  expect(webm.includes('V_VP')).toBe(true);
});

test('fits a mobile viewport and allows playback', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
});

function bassFixture(seconds: number) {
  const rate = 16000;
  const pcmLength = Math.floor(rate * seconds) * 2;
  const wav = Buffer.alloc(44 + pcmLength);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + pcmLength, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcmLength, 40);
  for (let index = 0; index < pcmLength / 2; index++) {
    wav.writeInt16LE(Math.round(6000 * Math.sin(index / rate * 2 * Math.PI * 110)), 44 + index * 2);
  }
  return wav;
}

test('decodes an imported WAV and seeks on the audio clock', async ({ page }) => {
  const wav = bassFixture(4);
  await page.locator('input[accept^="audio/"]').setInputFiles({ name: 'synthetic-bass.wav', mimeType: 'audio/wav', buffer: wav });
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.locator('.wave-header')).toContainText('synthetic-bass.wav');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('slider', { name: 'Seek' }).evaluate((input: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '3');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('.wave-times span').first()).toHaveText('00:03');
});

test('accepts a microphone stream and closes it on stop', async ({ page }) => {
  await page.getByRole('button', { name: 'Source menu' }).click();
  await page.getByRole('button', { name: 'Microphone', exact: true }).click();
  await expect(page.locator('.wave-header')).toContainText('Live input');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

test('exports a complete audio file on a fixed WebCodecs clock', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  test.skip(!await page.evaluate(() => typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined'),
    'This browser does not support WebCodecs audio and video encoding.');
  await page.locator('input[accept^="audio/"]').setInputFiles({
    name: 'export-fixture.wav', mimeType: 'audio/wav', buffer: bassFixture(.55),
  });
  await expect(page.locator('.wave-header')).toContainText('export-fixture.wav');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 70_000 }),
    page.getByRole('button', { name: 'Export track', exact: true }).click(),
  ]);
  const filename = testInfo.outputPath('offline.webm');
  await file.saveAs(filename);
  const bytes = await readFile(filename);
  expect(bytes.includes('V_VP8')).toBe(true);
  expect(bytes.includes('A_OPUS')).toBe(true);
  const duration = await page.evaluate(async videoText => {
    const bytes = Uint8Array.from(atob(videoText), char => char.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise<number>((resolve, reject) => {
        const video = document.createElement('video');
        video.onloadedmetadata = () => resolve(video.duration);
        video.onerror = () => reject(new Error('WebM metadata could not be decoded.'));
        video.src = url;
      });
    } finally { URL.revokeObjectURL(url); }
  }, bytes.toString('base64'));
  expect(duration).toBeGreaterThanOrEqual(.52);
  expect(duration).toBeLessThan(.62);
});

test('cancels an offline export without saving a partial file', async ({ page }) => {
  test.skip(!await page.evaluate(() => typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined'),
    'This browser does not support WebCodecs.');
  const downloads: string[] = [];
  page.on('download', file => { downloads.push(file.suggestedFilename()); });
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await page.getByRole('button', { name: 'Export track', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel export', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Export cancelled.');
  await expect(page.getByRole('button', { name: 'Record', exact: true })).toBeEnabled();
  expect(downloads).toEqual([]);
});
