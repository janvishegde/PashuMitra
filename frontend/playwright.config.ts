import { defineConfig } from '@playwright/test'

// Set E2E_BASE_URL (for example https://localhost:8443) to test a running release instead of
// the development server.
const release = process.env.E2E_BASE_URL
const base = release ?? 'http://localhost:5173'

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  use: {
    baseURL: base,
    // Tests start past the first-run welcome screens; welcome.e2e.ts clears this.
    storageState: {
      cookies: [],
      origins: [{ origin: base, localStorage: [{ name: 'pm.welcomed', value: '1' }, { name: 'pm.loginSkipped', value: '1' }] }],
    },
    // The release uses its own certificate. The flag (unlike ignoreHTTPSErrors alone) also lets
    // the service worker register.
    ignoreHTTPSErrors: Boolean(release),
    launchOptions: release ? { args: ['--ignore-certificate-errors'] } : {},
  },
  webServer: release
    ? undefined
    : { command: 'npm run dev -- --port 5173', url: 'http://localhost:5173', reuseExistingServer: true },
})
