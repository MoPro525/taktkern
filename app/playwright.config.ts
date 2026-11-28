import { defineConfig, devices } from '@playwright/test';

// Browser-Tests der Oberfläche. Profil `iphone-hoch` = WebKit (die Engine des iPhones) bei 390×844. Die App läuft über
// Vite (1420).

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  reporter: [['list']],
  use: { trace: 'off', baseURL: 'http://localhost:1420' },
  projects: [
    {
      name: 'iphone-hoch',
      use: { ...devices['Desktop Safari'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true },
    },
  ],
  webServer: [{ command: 'npm run dev', url: 'http://localhost:1420', reuseExistingServer: true }],
});
