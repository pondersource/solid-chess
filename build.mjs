// node build.mjs   builds the web app into dist/
import { build } from 'esbuild'
import { copyFileSync, cpSync } from 'node:fs'

// The browser tests can replace rs.js, see test/rs-stub.
const stub = Boolean(process.env.RS_STUB)
const outdir = stub ? 'dist-stub' : 'dist'
await build({
  entryPoints: { app: 'web-app/index.js' }, outdir,
  alias: stub ? { remotestoragejs: './test/rs-stub/index.mjs' } : {},
  bundle: true, minify: true, format: 'iife', target: 'es2022', logLevel: 'info',
  // The all-backends build has Node's crypto as an optional fallback.
  external: ['crypto', 'img/*']
})
copyFileSync('index.html', outdir + '/index.html')
copyFileSync('favicon.ico', outdir + '/favicon.ico')
cpSync('web-app/img', outdir + '/img', { recursive: true })
