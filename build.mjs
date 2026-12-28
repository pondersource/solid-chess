// node build.mjs   builds the web app into dist/
import { build } from 'esbuild'
import { copyFileSync, cpSync } from 'node:fs'

await build({
  entryPoints: { app: 'web-app/index.js' }, outdir: 'dist',
  bundle: true, minify: true, format: 'iife', target: 'es2022', logLevel: 'info',
  // The all-backends build has Node's crypto as an optional fallback.
  external: ['crypto', 'img/*']
})
copyFileSync('index.html', 'dist/index.html')
copyFileSync('favicon.ico', 'dist/favicon.ico')
cpSync('web-app/img', 'dist/img', { recursive: true })
