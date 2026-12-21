// Serveur statique de la démonstration (dist/), avec une politique de sécurité de contenu stricte : aucun script ni style en
// ligne, aucune origine externe. Usage : npm run build && QGI_DEMO_PORT=5183 npm run demo, puis http://127.0.0.1:5183/demo/
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const port = Number(process.env.QGI_DEMO_PORT || 5183)
export const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' }

createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost')
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return }
  if (url.pathname === '/' || url.pathname === '/demo') { res.writeHead(302, { location: '/demo/' }).end(); return }
  let path
  try { path = decodeURIComponent(url.pathname) } catch { res.writeHead(404).end(); return } // SEC-L83-06 : échappement % mal formé
  const rel = normalize(path.replace(/\/$/, '/index.html')).replace(/^([/\\])+/, '')
  const file = join(dist, rel)
  if (!file.startsWith(dist + sep) || !TYPES[extname(file)]) { res.writeHead(404).end(); return }
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': TYPES[extname(file)], 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' })
    res.end(req.method === 'HEAD' ? undefined : body)
  } catch { res.writeHead(404).end() }
}).listen(port, '127.0.0.1', () => console.log(`démo QGI : http://127.0.0.1:${port}/demo/`))
