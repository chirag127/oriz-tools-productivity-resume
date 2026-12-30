import { build } from 'esbuild'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const site = fileURLToPath(new URL('../../', import.meta.url))
const out = path.join(site, '../.runtime/resume-browser')
await mkdir(out, { recursive: true })
await build({
  absWorkingDir: site,
  stdin: {
    contents: `import React from 'react'; import { createRoot } from 'react-dom/client'; import Builder from './src/components/Builder'; createRoot(document.getElementById('root')).render(<Builder />);`,
    resolveDir: site,
    loader: 'tsx',
  },
  bundle: true,
  jsx: 'automatic',
  format: 'esm',
  outfile: path.join(out, 'builder.js'),
  define: { 'process.env.NODE_ENV': '"development"' },
  plugins: [{
    name: 'no-ai-transport',
    setup(b) {
      b.onResolve({ filter: /^\.\.\/lib\/ai$/ }, () => ({ path: 'blocked-ai', namespace: 'fixture' }))
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export function rewriteBullet() { return new Promise(resolve => { window.__resumeAiResolve = resolve }) } export const tailorBullet = rewriteBullet;', loader: 'js' }))
    },
  }],
})
await writeFile(path.join(out, 'index.html'), '<!doctype html><html><head><title>Resume synthetic component fixture</title><meta charset="utf-8"><link rel="stylesheet" href="/builder.css"></head><body><div id="root"></div><script type="module" src="/builder.js"></script></body></html>')
const server = createServer(async (req, res) => {
  const files = { '/': ['index.html', 'text/html'], '/builder.js': ['builder.js', 'text/javascript'], '/builder.css': [path.join(site, 'src/styles/builder.css'), 'text/css'] }
  const file = files[new URL(req.url, 'http://127.0.0.1:4425').pathname]
  if (!file) { res.writeHead(404).end(); return }
  try {
    res.setHeader('Content-Type', file[1])
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'")
    res.end(await readFile(path.isAbsolute(file[0]) ? file[0] : path.join(out, file[0])))
  } catch { res.writeHead(500).end() }
})
server.listen(4425, '127.0.0.1', () => console.log('Resume fixture ready on http://127.0.0.1:4425'))
