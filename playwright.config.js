import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.js',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:8118',
    locale: 'en-US',
    trace: 'retain-on-failure'
  },
  webServer: [
    { command: 'npm start', url: 'http://127.0.0.1:8118', timeout: 120_000 },
    {
      command: 'node test/storage-server.cjs', url: 'http://127.0.0.1:8113',
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 }
    }
  ]
})
