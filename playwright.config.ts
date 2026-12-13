import { defineConfig } from '@playwright/test';

const externalUrl = process.env.RESONANCE_URL;
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.e2e.ts',
  workers: 1,
  timeout: 45_000,
  use: {
    baseURL: externalUrl ?? 'http://127.0.0.1:3000',
    browserName: 'chromium',
    viewport: { width: 1200, height: 800 },
    launchOptions: {
      executablePath: process.env.RESONANCE_CHROMIUM,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
  },
  webServer: externalUrl ? undefined : {
    command: 'npm run preview',
    url: 'http://127.0.0.1:3000', reuseExistingServer: !process.env.CI,
  },
});
