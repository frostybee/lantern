import { defineConfig, devices } from '@playwright/test';

// The tests of the components, on pages that load the built files from dist/. `pnpm test:ui`
// builds first.
export default defineConfig({
  testDir: 'tests/ui',
  testMatch: '*.spec.ts',
  // It measures time, and runs after the others: see tests/ui/timing.config.ts.
  testIgnore: 'build.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? 'github' : 'list',
  use: { baseURL: 'http://127.0.0.1:4330/tests/ui/pages/' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'pnpm exec vite --config tests/ui/vite.config.ts',
    url: 'http://127.0.0.1:4330/tests/ui/pages/modal.html',
    reuseExistingServer: !process.env['CI'],
  },
});
