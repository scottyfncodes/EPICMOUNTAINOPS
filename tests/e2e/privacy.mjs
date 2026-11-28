/**
 * Privacy probe for a DEPLOYED atlas. Read-only: it never saves, deletes or
 * uploads anything, so it is safe to run against production.
 *
 *   BASE_URL=https://epic-mountain-ops.vercel.app npm run test:privacy
 *   # optional role checks (keys travel only in headers / POST bodies):
 *   OPS_READ_KEY=… OPS_EDIT_KEY=… BASE_URL=… npm run test:privacy
 *   # other hostnames that must not serve content (comma separated):
 *   PROBE_ALSO=https://<deployment>.vercel.app,https://<alias>.vercel.app
 *
 * The edit-key check posts an invalid entity: an authorized editor gets a
 * validation error (400) and nothing is written; anyone else gets 401.
 */
const BASE = process.env.BASE_URL?.replace(/\/$/, '')
if (!BASE) {
  console.error('Set BASE_URL')
  process.exit(2)
}
const READ_KEY = process.env.OPS_READ_KEY
const EDIT_KEY = process.env.OPS_EDIT_KEY
const ALSO = (process.env.PROBE_ALSO || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
const results = []
const ok = (name, pass, extra = '') => {
  results.push({ name, pass, extra })
  console.log(`  ${pass ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`)
}
const get = (path, headers = {}, base = BASE) => fetch(base + path, { headers, redirect: 'manual' })
const post = (path, body, headers = {}) =>
  fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), redirect: 'manual' })

const PROTECTED = ['/api/content', '/api/versions?id=wf-jrt-fitting', '/api/entities?deleted=1', '/api/images?id=missing', '/api/products', '/api/trade-policy']
/** Strings that only exist in the content, never in the app shell. */
const CONTENT_MARKERS = ['Out of stock: options for the family', 'Employee field notes', 'ASTM authorization & signature record']

console.log(`Privacy probe → ${BASE}\n\nAnonymous`)
for (const p of PROTECTED) {
  const r = await get(p)
  const body = await r.text()
  ok(`${p} refused`, r.status === 401 && !CONTENT_MARKERS.some((m) => body.includes(m)), `HTTP ${r.status}`)
}
for (const p of PROTECTED.slice(0, 1)) {
  // Second request: a CDN must not have kept anything for anyone.
  const r = await get(p)
  ok(`${p} not served from a CDN cache`, r.status === 401 && r.headers.get('x-vercel-cache') !== 'HIT', r.headers.get('x-vercel-cache') || 'no cache header')
}
ok('forged session cookie refused', (await get('/api/content', { cookie: 'ops_read=forged' })).status === 401)
ok('wrong key refused', (await get('/api/content', { 'x-ops-key': 'not-the-key' })).status === 401)
ok('key in a URL is ignored', (await get('/api/content?key=x&x-ops-key=x')).status === 401)
const auth = await (await get('/api/auth')).json()
ok('server reports private mode', auth.private === true)
const health = await (await get('/api/health')).json()
ok('health reveals no content', Object.keys(health).sort().join() === 'editingConfigured,ok,private')
ok('anonymous write refused', (await post('/api/entities', { entity: {} })).status === 401)
ok('anonymous catalog write refused', (await post('/api/products', { import: [] })).status === 401)

const page = await get('/')
const html = await page.text()
ok('app shell carries noindex (header)', /noindex/.test(page.headers.get('x-robots-tag') || ''))
ok('app shell carries noindex (meta)', /<meta name="robots" content="noindex/.test(html))
ok('app shell says EMO is unofficial', /unofficial personal reference tool/i.test(html))
ok('API carries noindex', /noindex/.test((await get('/api/auth')).headers.get('x-robots-tag') || ''))
const scripts = [...new Set([...html.matchAll(/assets\/[\w.-]+\.js/g)].map((m) => m[0]))]
let bundle = ''
for (const s of scripts) bundle += await (await get('/' + s)).text()
// Lazy chunks are referenced from the entry bundle.
for (const s of new Set([...bundle.matchAll(/assets\/[\w.-]+\.js/g)].map((m) => m[0]))) if (!scripts.includes(s)) bundle += await (await get('/' + s)).text()
ok('client bundles contain no content', bundle.length > 0 && !CONTENT_MARKERS.some((m) => bundle.includes(m)), `${Math.round(bundle.length / 1024)} KB scanned`)
ok('client bundles contain no credentials or connection strings', !/postgres(ql)?:\/\/|neon\.tech|npg_[A-Za-z0-9]{8,}/.test(bundle))

for (const base of ALSO) {
  const r = await get('/api/content', {}, base)
  ok(`${base.replace(/^https:\/\//, '')} serves no content anonymously`, r.status === 401 || r.status === 302 || r.status === 403, `HTTP ${r.status}`)
}

if (READ_KEY) {
  console.log('\nRead-only key')
  const h = { 'x-ops-key': READ_KEY }
  const r = await get('/api/content', h)
  const body = r.status === 200 ? await r.json() : null
  ok('reads content', r.status === 200 && body.entities.length > 0)
  ok('is not an editor', body?.editable === false)
  ok('content is not cacheable', /no-store/.test(r.headers.get('cache-control') || ''))
  ok('reads history', (await get('/api/versions?id=wf-jrt-fitting', h)).status === 200)
  ok('cannot save', (await post('/api/entities', { entity: {} }, h)).status === 401)
  ok('cannot read the product catalog (owner only)', (await get('/api/products', h)).status === 401)
  ok('cannot delete', (await fetch(BASE + '/api/entities?id=does-not-exist', { method: 'DELETE', headers: h })).status === 401)
  ok('cannot upload', (await post('/api/images', {}, h)).status === 401)
  ok('cannot caption', (await fetch(BASE + '/api/images', { method: 'PATCH', headers: { ...h, 'Content-Type': 'application/json' }, body: '{}' })).status === 401)
  const u = await post('/api/auth', { key: READ_KEY, remember: false })
  const role = (await u.json()).role
  const cookie = (u.headers.getSetCookie?.() || [])[0] || ''
  ok('unlock reports role "read"', role === 'read')
  ok('session cookie is HttpOnly, Secure, SameSite=Strict and holds no key', /HttpOnly/.test(cookie) && /Secure/.test(cookie) && /SameSite=Strict/.test(cookie) && !cookie.includes(READ_KEY))
  const jar = { cookie: cookie.split(';')[0] }
  ok('session reads', (await get('/api/content', jar)).status === 200)
  ok('session cannot write', (await post('/api/entities', { entity: {} }, jar)).status === 401)
  const after = await get('/api/content')
  ok('anonymous still refused after an authorized read (no cache bleed)', after.status === 401)
}

if (EDIT_KEY) {
  console.log('\nEdit key')
  const h = { 'x-ops-key': EDIT_KEY }
  const r = await get('/api/content', h)
  ok('reads content as an editor', r.status === 200 && (await r.json()).editable === true)
  const w = await post('/api/entities', { entity: {} }, h)
  ok('passes write authorization (invalid entity refused by validation, nothing saved)', w.status === 400, `HTTP ${w.status}`)
  ok('unlock reports role "edit"', (await (await post('/api/auth', { key: EDIT_KEY, remember: false })).json()).role === 'edit')
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
