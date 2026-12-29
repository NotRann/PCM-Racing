import { defineConfig } from '@playwright/test';

/** CI machines have no GPU, so Chromium's software renderer is used. It is slow but correct. */
const softwareGl = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const softwareWebGpu = [
  '--enable-unsafe-webgpu',
  '--use-webgpu-adapter=swiftshader',
  '--enable-features=Vulkan',
  '--use-angle=swiftshader',
];
/** Set PCM_CHROME to use an installed browser instead of Playwright's download. */
const executablePath = process.env.PCM_CHROME || undefined;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { viewport: { width: 480, height: 270 }, baseURL: 'http://localhost:4173' },
  projects: [
    {
      name: 'webgl2',
      testIgnore: /webgpu|dev-server/,
      use: { launchOptions: { args: softwareGl, executablePath } },
    },
    {
      name: 'webgpu',
      testMatch: /webgpu/,
      use: {
        // The default headless shell has no WebGPU adapter. CI runners come with full Chrome.
        channel: executablePath ? undefined : process.env.CI ? 'chrome' : 'chromium',
        launchOptions: { args: softwareWebGpu, executablePath },
      },
    },
    {
      name: 'dev-server',
      testMatch: /dev-server/,
      use: {
        baseURL: 'http://localhost:5173',
        launchOptions: { args: softwareGl, executablePath },
      },
    },
  ],
  webServer: [
    {
      command: 'npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
