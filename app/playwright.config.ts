import { defineConfig } from '@playwright/test'

// Browser tests run against the local Firebase emulators (see the "test"
// script in package.json), never against the live database.
const PORT = 5199

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}/Dog-Groomer-App/`,
    timezoneId: 'America/New_York',
    viewport: { width: 1300, height: 1000 },
    actionTimeout: 15_000,
    screenshot: 'only-on-failure',
  },
  webServer: {
    // Test a built copy, like the one that gets published.
    command: `npx vite build --outDir node_modules/.e2e-dist && npx vite preview --outDir node_modules/.e2e-dist --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/Dog-Groomer-App/`,
    reuseExistingServer: false,
    // These override any .env file, so real project keys are never used here.
    env: {
      VITE_USE_FIREBASE_EMULATORS: 'true',
      VITE_FIREBASE_API_KEY: 'demo-api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-project.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-project',
      VITE_FIREBASE_STORAGE_BUCKET: 'demo-project.appspot.com',
    },
  },
})
