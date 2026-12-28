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
      // The app with rs-stub in place of rs.js, for stub.spec.js.
      command: 'node build.mjs && npx http-server dist-stub -c-1 -a 127.0.0.1 -p 8315 --silent',
      env: { RS_STUB: '1' }, url: 'http://127.0.0.1:8315', timeout: 120_000
    },
    {
      command: 'node test/storage-server.cjs', url: 'http://127.0.0.1:8113',
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 }
    }
  ]
})
