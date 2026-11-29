#!/usr/bin/env node
/**
 * End-to-end suite for Epic Mountain Ops.
 *
 *   npm run test:e2e                 # boots isolated dev servers on throwaway Postgres (PGlite)
 *   BASE_URL=https://… OPS_EDIT_KEY=… npm run test:e2e   # runs against a deployed preview
 *
 * Against a deployment it WRITES test data — only point it at a preview
 * deployment backed by the preview database branch, never production.
 * Set VERCEL_SHARE=<_vercel_share token> to pass Vercel deployment protection.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
let pw
try {
  pw = require('playwright')
} catch {
  console.error('Playwright is required: npm i -g playwright && npx playwright install chromium')
  process.exit(2)
}
const { chromium, devices } = pw
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const REMOTE = process.env.BASE_URL?.replace(/\/$/, '')
// Never run (it writes test data) against the production site.
if (REMOTE && /^https?:\/\/epic-mountain-ops\.vercel\.app$/i.test(REMOTE)) {
  console.error('Refusing to run against production. Use a preview deployment URL.')
  process.exit(2)
}
const RUN_START = new Date().toISOString()
const RUN_TAG = `E2E ${Date.now().toString(36)}`
const KEY = REMOTE ? process.env.OPS_EDIT_KEY : 'e2e-local-key-123'
/** Read-only key. Remote runs use it (when given) to open private deployments as a reader. */
const READ_KEY = REMOTE ? process.env.OPS_READ_KEY : 'e2e-local-read-key-456'
const SHOTS = process.env.E2E_SHOTS
const PHONES = ['iPhone SE', 'iPhone 14 Pro', 'iPhone 15 Pro Max']
const results = []
let current = ''

const ok = (name, cond, extra = '') => {
  results.push({ suite: current, name, pass: Boolean(cond), extra })
  console.log(`${cond ? '  ✓' : '  ✗'} ${name}${extra ? ` — ${extra}` : ''}`)
}

/* ------------------------------------------------------------------ */
/* servers                                                             */
/* ------------------------------------------------------------------ */
async function startServer(port, env, { dir = mkdtempSync(join(tmpdir(), 'ops-e2e-')), keepDir = false, host = '127.0.0.1' } = {}) {
  // Run Vite directly (not via npx) in its own process group so stopping it stops everything.
  const child = spawn(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(port), '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT,
    env: { ...process.env, OPS_DEV_DB: 'pglite', OPS_DEV_DB_DIR: dir, OPS_EDIT_KEY: KEY, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  const stop = () => {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
    if (!keepDir) rmSync(dir, { recursive: true, force: true })
  }
  let log = ''
  child.stdout.on('data', (d) => (log += d))
  child.stderr.on('data', (d) => (log += d))
  const base = `http://${host}:${port}`
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(base + '/api/health')
      if (r.ok) return { base, stop }
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  stop()
  throw new Error('Dev server did not start:\n' + log)
}

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */
const share = process.env.VERCEL_SHARE ? `_vercel_share=${process.env.VERCEL_SHARE}` : ''
let shareCookie = ''
/** Exchange a Vercel share token for its access cookie (Node fetch has no cookie jar). */
async function initShare(base) {
  if (!share) return
  const r = await fetch(`${base}/?${share}`, { redirect: 'manual' })
  const cookies = (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0])
  shareCookie = cookies.join('; ')
  if (!shareCookie) throw new Error(`Vercel did not accept the share token (HTTP ${r.status})`)
  const probe = await fetch(base + '/api/health', { headers: { cookie: shareCookie }, redirect: 'manual' })
  if (probe.status !== 200) throw new Error(`Share cookie did not grant access (HTTP ${probe.status})`)
}

/** A private deployment needs a read session for every read; a session never authorizes writes. */
async function initReadSession(base) {
  const r = await fetch(base + '/api/auth', withCookie({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: READ_KEY || KEY }) }))
  const c = (r.headers.getSetCookie?.() || []).map((x) => x.split(';')[0]).find((x) => x.startsWith('ops_read='))
  if (c) shareCookie = [shareCookie, c].filter(Boolean).join('; ')
}
const withCookie = (init = {}) => (shareCookie ? { ...init, headers: { ...(init.headers || {}), cookie: shareCookie } } : init)

async function newPage(browser, deviceOrViewport, base, extra = {}) {
  const opts = { ...(typeof deviceOrViewport === 'string' ? { ...devices[deviceOrViewport] } : { viewport: deviceOrViewport }), ...extra }
  const ctx = await browser.newContext(opts)
  if (share) await (await ctx.newPage()).goto(`${base}/?${share}`).then(() => {})
  // Private deployments: open as a reader (the browser context shares this cookie).
  if (REMOTE) await ctx.request.post(`${base}/api/auth`, { data: { key: READ_KEY || KEY } }).catch(() => {})
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    if (/401 \(Unauthorized\)/.test(t)) return // expected in auth tests
    if ((m.location()?.url || '').startsWith('https://vercel.live/')) return // Vercel's preview toolbar, injected on previews only — not the app
    errors.push(t)
  })
  return { ctx, page, errors }
}

async function unlockByStorage(page, base) {
  await page.goto(base + '/', { waitUntil: 'networkidle' })
  await page.evaluate((k) => localStorage.setItem('ops.editKey', k), KEY)
}

const vp = (page) =>
  page.evaluate(() => {
    const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform)
    return { x: m.e, y: m.f, z: m.a }
  })

async function api(base, path, init = {}) {
  const r = await fetch(base + path, withCookie(init))
  let body = null
  try {
    body = await r.json()
  } catch {
    /* binary */
  }
  return { status: r.status, body, headers: r.headers }
}
const content = async (base) => (await api(base, '/api/content')).body.entities
const entity = async (base, id) => (await content(base)).find((e) => e.id === id)
const jsonPost = (body, key = KEY) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ops-key': key }, body: JSON.stringify(body) })

/* ------------------------------------------------------------------ */
/* suites                                                              */
/* ------------------------------------------------------------------ */
async function apiSuite(base) {
  current = 'API & integrity'
  console.log('\n' + current)
  const bad = await api(base, '/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"key":"nope"}' })
  ok('wrong key rejected', bad.status === 401)
  const good = await api(base, '/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: KEY }) })
  ok('right key accepted and opens a HttpOnly read session', good.status === 200 && /ops_read=.*HttpOnly/.test(good.headers.get('set-cookie') || ''))
  ok('write without key refused', (await api(base, '/api/entities', jsonPost({ entity: {} }, ''))).status === 401)
  ok('API sends nosniff', (await api(base, '/api/content')).headers.get('x-content-type-options') === 'nosniff')

  const wf = await entity(base, 'wf-snb-intake')
  const dup = { ...wf, nodes: [...wf.nodes, { ...wf.nodes[0] }] }
  const r1 = await api(base, '/api/entities', jsonPost({ entity: dup, baseUpdatedAt: wf.updatedAt }))
  ok('server rejects duplicate step ids', r1.status === 400 && /share the id/.test(r1.body.error))
  const dangling = { ...wf, edges: [...wf.edges, { id: 'x', source: 'start', target: 'ghost' }] }
  ok('server rejects dangling connections', (await api(base, '/api/entities', jsonPost({ entity: dangling, baseUpdatedAt: wf.updatedAt }))).status === 400)
  const gl = await entity(base, 'gl-fleet')
  const v1 = await api(base, '/api/entities', jsonPost({ entity: { ...gl, status: 'verified' }, baseUpdatedAt: gl.updatedAt }))
  ok('server refuses Verified backed only by the placeholder source', v1.status === 400 && /authorized/.test(v1.body.error))
  const stale = await api(base, '/api/entities', jsonPost({ entity: { ...gl, title: 'Fleet' }, baseUpdatedAt: 'stale' }))
  ok('stale edit refused (409) instead of overwriting', stale.status === 409)
  const saved = await api(base, '/api/entities', jsonPost({ entity: { ...gl, notes: 'e2e' }, baseUpdatedAt: gl.updatedAt }))
  ok('save increments the revision', saved.status === 200 && saved.body.entity.rev === (gl.rev ?? 1) + 1, `rev ${gl.rev ?? 1}→${saved.body?.entity?.rev}`)

  const del = await api(base, '/api/entities?id=gl-fleet', { method: 'DELETE', headers: { 'x-ops-key': KEY } })
  const listed = await api(base, '/api/entities?deleted=1')
  ok('delete is soft and listed for restore', del.status === 200 && listed.body.entities.some((e) => e.id === 'gl-fleet'))
  const restored = await api(base, '/api/entities', jsonPost({ entity: listed.body.entities.find((e) => e.id === 'gl-fleet'), action: 'restore' }))
  const vers = (await api(base, '/api/versions?id=gl-fleet')).body.versions.map((v) => v.action)
  ok('restore brings it back with full history', restored.status === 200 && vers.slice(0, 3).join() === 'restore,delete,update' && vers.at(-1) === 'seed', vers.join())

  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const up = await api(base, '/api/images', jsonPost({ dataUrl: 'data:image/png;base64,' + png, width: 1, height: 1 }))
  const img = await fetch(`${base}/api/images?id=${up.body.image.id}`, withCookie())
  const cc = img.headers.get('cache-control') || ''
  ok('image upload + cached serving (public: immutable; private: this browser only)', img.status === 200 && img.headers.get('content-type') === 'image/png' && (/^public.*immutable/.test(cc) || /^private/.test(cc)), cc)
  ok('non-image uploads refused', [400, 415].includes((await api(base, '/api/images', jsonPost({ dataUrl: 'data:text/html;base64,PGgxPg==' }))).status))
}

const ROUTES = ['/', '/toolkit', '/toolkit/products', '/toolkit/policy', '/answers', '/answers/ans-jrt-out-of-stock', '/answers/ans-ski-where-to-start', '/explore', '/search?q=trade', '/?q=out%20of%20stock', '/departments', '/departments/dept-ski', '/workflows', '/workflows/wf-ski-intake', '/workflows/wf-ski-intake?node=info', '/workflows/wf-ski-intake?view=guide', '/systems', '/systems/sys-reservations', '/equipment', '/glossary', '/glossary/gl-din', '/review', '/review/gaps', '/review/integrity', '/search?q=boot', '/add', '/departments/dept-jr-trades', '/workflows/wf-jrt-fitting', '/workflows/wf-jrt-fitting?view=map&node=astm', '/workflows/wf-jrt-out-of-stock', '/review/sources', '/glossary/gl-astm']

async function layoutSuite(browser, base) {
  current = 'iPhone layouts'
  console.log('\n' + current)
  for (const dev of PHONES) {
    const { ctx, page, errors } = await newPage(browser, dev, base)
    const widened = []
    for (const r of ROUTES) {
      await page.goto(base + r, { waitUntil: 'networkidle' })
      await page.waitForTimeout(200)
      if ((await page.evaluate(() => innerWidth)) > page.viewportSize().width) widened.push(r)
    }
    ok(`${dev}: no horizontal overflow on ${ROUTES.length} routes`, widened.length === 0, widened.join(' '))
    ok(`${dev}: no console errors`, errors.length === 0, errors.slice(0, 3).join(' | '))
    await ctx.close()
  }
  const { ctx, page } = await newPage(browser, 'iPhone 14 Pro', base)
  await page.goto(base + '/', { waitUntil: 'networkidle' })
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('.rail__item, .topbar .iconbtn, .btn, .xctl, .qchip')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && (r.height < 36 || r.width < 36)
      })
      .map((el) => el.textContent.trim() || el.getAttribute('aria-label')),
  )
  ok('touch targets ≥ 36px', small.length === 0, small.join(', '))
  await ctx.close()
}

async function explorerSuite(browser, base) {
  current = 'Workflow explorer'
  console.log('\n' + current)
  const { ctx, page, errors } = await newPage(browser, 'iPhone 14 Pro', base)
  await page.goto(base + '/workflows/wf-ski-return', { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  await page.locator('.react-flow__node[data-id="damage"]').tap()
  await page.waitForTimeout(400)
  ok('tap a step opens its page', (await page.locator('.sheet--explorer .sheet__title').textContent()).includes('Damage'))
  ok('URL deep-links the step', page.url().includes('node=damage'))
  await page.locator('.nextbtn--yes').tap()
  await page.waitForTimeout(400)
  ok('branch buttons walk the flow', page.url().includes('node=tag'))
  await page.goto(base + '/workflows/wf-ski-return?node=to-shop', { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.locator('.handoff').tap()
  await page.waitForTimeout(900)
  ok('hand-off opens the linked workflow', page.url().includes('/workflows/wf-jrt-repair'))
  ok('came-from breadcrumb leads back', await page.locator('.camefrom', { hasText: 'SKI-05' }).isVisible())
  const routes = await page.evaluate(() => [...document.querySelectorAll('.react-flow__edge')].length)
  ok('connectors render', routes > 8, String(routes))

  const cdp = await ctx.newCDPSession(page)
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) })
  const before = await vp(page)
  await touch('touchStart', [[165, 420], [225, 420]])
  for (let i = 1; i <= 10; i++) await touch('touchMove', [[165 - i * 9, 420], [225 + i * 9, 420]])
  await touch('touchEnd', [])
  await page.waitForTimeout(300)
  const pinch = await vp(page)
  ok('pinch-to-zoom', pinch.z > before.z * 1.3, `${before.z.toFixed(2)}→${pinch.z.toFixed(2)}`)
  await touch('touchStart', [[200, 450]])
  for (let i = 1; i <= 10; i++) await touch('touchMove', [[200 - i * 8, 450 - i * 10]])
  await touch('touchEnd', [])
  await page.waitForTimeout(300)
  const pan = await vp(page)
  ok('drag to pan', Math.abs(pan.x - pinch.x) > 40)
  await touch('touchStart', [[150, 450], [250, 450]])
  for (let i = 1; i <= 10; i++) await touch('touchMove', [[150 + i * 8, 450 + i * 6], [250 + i * 8, 450 + i * 6]])
  await touch('touchEnd', [])
  await page.waitForTimeout(300)
  ok('two-finger pan', Math.abs((await vp(page)).x - pan.x) > 30)
  await page.locator('button[aria-label="Fit whole workflow"]').tap()
  await page.waitForTimeout(700)
  ok('fit to screen', (await vp(page)).z < pinch.z)

  for (const lens of ['Status', 'Gaps', 'Systems']) {
    await page.getByRole('radio', { name: lens, exact: true }).tap()
    await page.waitForTimeout(250)
  }
  ok('lenses tint steps', (await page.locator('.opsnode.tone--hit, .opsnode.tone--gap, .opsnode.tone--unverified').count()) > 0)
  await page.getByRole('radio', { name: 'Gaps', exact: true }).tap()
  const repair = await entity(base, 'wf-jrt-repair')
  const unknownHere = repair.nodes.filter((n) => n.kind === 'unknown').length
  ok('gaps lens flags unknown steps', (await page.locator('.opsnode--unknown.tone--gap').count()) === unknownHere, String(unknownHere))
  await page.getByRole('radio', { name: 'Flow', exact: true }).tap()
  await page.locator('button[aria-label="Field guide view"]').tap()
  await page.waitForTimeout(300)
  ok('guide view lists every step in order', (await page.locator('.guidestep, .guidemark').count()) === repair.nodes.length, String(repair.nodes.length))
  ok('guide groups steps into Do / Know / Check', (await page.locator('.guide .dkc--check').count()) > 0)
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

async function learningSuite(browser, base) {
  current = 'Learning & navigation'
  console.log('\n' + current)
  const all = await content(base)
  const wfs = all.filter((e) => e.type === 'workflow')
  const { ctx, page, errors } = await newPage(browser, 'iPhone 14 Pro', base)

  // route map (now under Explore) mirrors the hand-off data
  await page.goto(base + '/explore', { waitUntil: 'networkidle' })
  ok('route map shows every workflow once', (await page.locator('.routemap .station').count()) === wfs.length, `${wfs.length} workflows`)
  const handoffs = wfs.flatMap((w) => w.nodes.filter((n) => n.kind === 'link' && n.linkWorkflowId).map((n) => [w, wfs.find((x) => x.id === n.linkWorkflowId)]))
  const crossing = handoffs.filter(([a, b]) => b && a.departmentIds[0] !== b.departmentIds[0]).length
  ok('route map interchanges match cross-department hand-offs', (await page.locator('.routemap .xfer--out').count()) === crossing, String(crossing))
  ok('route map breaks where no hand-off exists', (await page.locator('.routemap .route__gap').count()) >= 1)

  // department hub: each workflow once on the line, topics as an index
  await page.goto(base + '/departments/dept-ski', { waitUntil: 'networkidle' })
  const skiWf = wfs.filter((w) => w.departmentIds[0] === 'dept-ski')
  const stationHrefs = await page.locator('.routemap .station__link').evaluateAll((els) => els.map((e) => e.getAttribute('href')))
  ok('hub line lists each workflow exactly once', stationHrefs.length === skiWf.length && new Set(stationHrefs).size === stationHrefs.length, `${stationHrefs.length}`)
  const ski = all.find((e) => e.id === 'dept-ski')
  ok('hub keeps every topic', (await page.locator('.topic').count()) >= ski.sections.length)

  // guide: decisions jump to the right step; show on map selects it
  await page.goto(base + '/workflows/wf-ski-intake?view=guide', { waitUntil: 'networkidle' })
  await page.waitForTimeout(400)
  await page.locator('.choice', { hasText: 'Yes' }).first().tap()
  await page.waitForTimeout(700)
  const top = await page.locator('#g-lookup').boundingBox()
  ok('guide choice jumps to its step', top.y < 260, `y=${Math.round(top.y)}`)
  await page.locator('#g-lookup .guidestep__foot button', { hasText: 'Show on map' }).tap()
  await page.waitForTimeout(800)
  ok('show on map opens that step on the map', page.url().includes('node=lookup') && (await page.locator('.react-flow__node.selected[data-id="lookup"]').count()) === 1)
  ok('step panel organises Do / Know / Check', (await page.locator('.sheet--explorer .dkc--do').count()) === 1)

  // glossary terms explain themselves in place
  await page.goto(base + '/workflows/wf-ski-boot-fit?node=bsl', { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  const here = page.url()
  await page.locator('.sheet--explorer a.gloss').first().tap()
  await page.waitForTimeout(300)
  ok('glossary term opens a definition without leaving the map', page.url() === here && (await page.locator('.peek__def').isVisible()))
  await page.keyboard.press('Escape')
  ok('definition closes', !(await page.locator('.peek').isVisible()))
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()

  // phones on their side: the panel docks beside the map
  for (const dev of ['iPhone SE landscape', 'iPhone 14 Pro landscape', 'iPhone 15 Pro Max landscape']) {
    const l = await newPage(browser, dev, base)
    await l.page.goto(base + '/workflows/wf-ski-boot-fit?node=bsl', { waitUntil: 'networkidle' })
    await l.page.waitForTimeout(800)
    const r = await l.page.evaluate(() => {
      const s = document.querySelector('.sheet--explorer').getBoundingClientRect()
      const n = document.querySelector('.react-flow__node.selected').getBoundingClientRect()
      return { beside: n.right <= s.left + 4 && n.left >= 0, tall: s.height > innerHeight * 0.6, overflow: document.documentElement.scrollWidth > innerWidth }
    })
    ok(`${dev}: step panel docks beside the map`, r.beside && r.tall && !r.overflow, JSON.stringify(r))
    await l.ctx.close()
  }
}

async function editingSuite(browser, base) {
  current = 'Editing on iPhone'
  console.log('\n' + current)
  const { ctx, page, errors } = await newPage(browser, 'iPhone 14 Pro', base)
  await page.goto(base + '/explore', { waitUntil: 'networkidle' })
  await page.locator('button', { hasText: 'Unlock editing' }).tap()
  await page.locator('#edit-key').fill('wrong')
  await page.locator('form .btn--primary.btn--block').tap()
  await page.waitForTimeout(900)
  ok('unlock: wrong key refused', await page.locator('.error-text').isVisible())
  await page.locator('#edit-key').fill(KEY)
  await page.locator('form .btn--primary.btn--block').tap()
  await page.waitForTimeout(1000)
  ok('unlock: key accepted', await page.locator('button[aria-label="Signed in — tap to sign out"]').isVisible())

  await page.goto(base + '/workflows/wf-snb-intake', { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  const count = () => page.locator('.react-flow__node').count()
  const n0 = await count()
  await page.locator('button[aria-label="Edit workflow map"]').tap()
  await page.locator('.react-flow__node[data-id="info"]').tap()
  await page.waitForTimeout(300)
  await page.locator('.nodeeditor button', { hasText: 'Next step' }).tap()
  await page.waitForTimeout(400)
  ok('add next step', (await count()) === n0 + 1)
  await page.locator('.sheet--explorer .nodeeditor input').first().fill(RUN_TAG)
  await page.locator('.sheet--explorer .sheet__foot button[aria-label="Undo"]').tap()
  ok('undo groups typing into one step', (await page.locator('.react-flow__node', { hasText: RUN_TAG }).count()) === 0)
  await page.locator('.sheet--explorer .sheet__foot button[aria-label="Redo"]').tap()
  ok('redo', (await page.locator('.react-flow__node', { hasText: RUN_TAG }).count()) === 1)
  await page.locator('.sheet--explorer button[aria-label="Close panel"]').tap()
  await page.locator('.edgelabel', { hasText: 'Yes' }).first().tap()
  await page.locator('button', { hasText: 'Insert step here' }).tap()
  await page.waitForTimeout(500)
  ok('insert a step on a connector', (await count()) === n0 + 2)
  await page.waitForTimeout(700)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  ok('unsaved edits survive a reload', (await page.locator('.restored').isVisible()) && (await count()) === n0 + 2)
  await page.locator('.sheet--explorer .sheet__foot button', { hasText: 'Save' }).tap()
  await page.waitForTimeout(1500)
  const saved = await entity(base, 'wf-snb-intake')
  ok('saved to the database', saved.nodes.length === n0 + 2 && saved.nodes.some((n) => n.label === RUN_TAG))
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

async function captureSuite(browser, base) {
  current = 'Field capture'
  console.log('\n' + current)
  const { ctx, page, errors } = await newPage(browser, 'iPhone 14 Pro', base)
  await unlockByStorage(page, base)
  await page.goto(base + '/systems/sys-inventory', { waitUntil: 'networkidle' })
  await page.locator('button[aria-label="Capture information"]').tap()
  ok('capture pre-links the current page', (await page.locator('.aboutbar__chip').textContent()).includes('inventory'))
  await page.locator('.captile', { hasText: 'Observation' }).tap()
  await page.locator('.qchip', { hasText: 'Tip from a coworker' }).tap()
  await page.locator('button', { hasText: 'Save observation' }).tap()
  await page.waitForTimeout(1200)
  const obs = (await content(base))
    .filter((e) => e.type === 'note' && e.title === 'Tip from a coworker' && e.createdAt >= RUN_START)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .pop()
  ok('observation saved as Observed, first-hand source, linked', obs?.status === 'observed' && /First-hand/.test(obs.source) && obs.links[0].id === 'sys-inventory')

  const file = join(tmpdir(), `ops-e2e-${Date.now()}.png`)
  // 600×1200 PNG: white with a red band (stand-in for customer details)
  const shot = await page.evaluate((tag) => {
    const c = document.createElement('canvas')
    c.width = 600
    c.height = 1200
    const g = c.getContext('2d')
    g.fillStyle = '#fff'
    g.fillRect(0, 0, 600, 1200)
    g.fillStyle = '#dc1e1e'
    g.fillRect(60, 300, 480, 100)
    g.fillStyle = '#333'
    g.font = '28px sans-serif'
    g.fillText(tag, 60, 1100) // makes each run's image unique
    return c.toDataURL('image/png').split(',')[1]
  }, RUN_TAG)
  writeFileSync(file, Buffer.from(shot, 'base64'))
  const imagesBefore = new Set((await entity(base, 'wf-ski-intake')).nodes.find((n) => n.id === 'lookup').imageIds || [])
  await page.goto(base + '/workflows/wf-ski-intake?node=lookup', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.locator('.sheet--explorer .quickcap__btn', { hasText: 'Screenshot' }).tap()
  await page.setInputFiles('.sheet--capture input[type=file]', file)
  await page.waitForTimeout(1200)
  const box = await page.locator('.annot__canvas').boundingBox()
  const fx = (x) => box.x + (x / 600) * box.width
  const fy = (y) => box.y + (y / 1200) * box.height
  await page.locator('.annot__tool', { hasText: 'Redact' }).tap()
  await page.mouse.move(fx(40), fy(280))
  await page.mouse.down()
  await page.mouse.move(fx(560), fy(420), { steps: 5 })
  await page.mouse.up()
  await page.locator('.annot__tool', { hasText: 'Arrow' }).tap()
  await page.mouse.move(fx(100), fy(900))
  await page.mouse.down()
  await page.mouse.move(fx(400), fy(700), { steps: 5 })
  await page.mouse.up()
  ok('annotator records marks across the whole image', (await page.locator('.annot__canvas').getAttribute('data-marks')) === '2')
  await page.locator('.annot button', { hasText: 'Use image' }).tap()
  await page.locator('.qchip', { hasText: 'System screen' }).tap()
  await page.locator('.sheet--capture .btn--primary', { hasText: 'Attach to' }).tap()
  await page.waitForTimeout(2000)
  const node = (await entity(base, 'wf-ski-intake')).nodes.find((n) => n.id === 'lookup')
  const imgId = (node.imageIds || []).find((i) => !imagesBefore.has(i))
  ok('screenshot attached to the step', Boolean(imgId))
  if (!imgId) throw new Error('no new image attached')
  const px = await page.evaluate(async (id) => {
    const img = new Image()
    img.src = '/api/images?id=' + id
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    return [...g.getImageData(Math.round(img.naturalWidth / 2), Math.round(img.naturalHeight * (350 / 1200)), 1, 1).data]
  }, imgId)
  ok('redaction is baked into the uploaded pixels', px[0] < 60, JSON.stringify(px))
  rmSync(file, { force: true })
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

async function reviewSuite(browser, base) {
  current = 'Review & verification'
  console.log('\n' + current)
  const { ctx, page, errors } = await newPage(browser, 'iPhone 14 Pro', base)
  await unlockByStorage(page, base)
  await page.goto(base + '/review', { waitUntil: 'networkidle' })
  // First unverified glossary entry still in the queue (fresh each run).
  const row = page.locator('.reviewrow').filter({ has: page.locator('a[href^="/glossary/"]') }).first()
  const targetId = decodeURIComponent((await row.locator('a').getAttribute('href')).split('/').pop())
  await row.locator('button', { hasText: 'Review' }).tap()
  const sheet = page.locator('.sheet--status')
  await sheet.getByRole('radio', { name: /^Verified/ }).tap()
  await sheet.locator('button', { hasText: 'Save review' }).tap()
  await page.waitForTimeout(300)
  ok('Verified blocked without an authorized source', await sheet.locator('.editor-foot__err').isVisible())
  await sheet.getByRole('radio', { name: /^Observed/ }).tap()
  await sheet.locator('.qchip', { hasText: 'First-hand observation' }).tap()
  await sheet.locator('#review-note').fill('Seen at the bench')
  await sheet.locator('button', { hasText: 'Save review' }).tap()
  await page.waitForTimeout(1200)
  const cam = await entity(base, targetId)
  ok('status changed deliberately with source', cam.status === 'observed' && /First-hand/.test(cam.source), targetId)
  const v = (await api(base, '/api/versions?id=' + encodeURIComponent(targetId))).body.versions[0]
  ok('change recorded in history', /Unverified → Observed: Seen at the bench/.test(v.note || ''))
  // Resolve a question this run created — never seeded content (remote runs share a database).
  const now = new Date().toISOString()
  const ownQ = { id: `note-e2e-${Date.now().toString(36)}`, type: 'note', kind: 'question', title: `${RUN_TAG} question to resolve`, status: 'unverified', links: [], resolved: false, createdAt: now, updatedAt: now }
  await api(base, '/api/entities', jsonPost({ entity: ownQ }))
  await page.goto(base + '/review', { waitUntil: 'networkidle' })
  const qCard = page.locator('.notecard--question:not(.is-resolved)', { hasText: RUN_TAG }).first()
  const qId = await qCard.getAttribute('id')
  await qCard.locator('button', { hasText: 'Answer' }).tap()
  await page.locator(`#ans-${qId}`).fill('E2E acceptance answer')
  await qCard.locator('button', { hasText: 'Resolve' }).tap()
  await page.waitForTimeout(1000)
  ok('questions resolve inline', (await entity(base, qId)).resolved === true, qId)
  await page.goto(base + '/review/gaps', { waitUntil: 'networkidle' })
  const allUnknown = (await content(base)).filter((e) => e.type === 'workflow').reduce((n, w) => n + w.nodes.filter((x) => x.kind === 'unknown').length, 0)
  ok('gaps list every unknown step', (await page.locator('.gapitem--unknown').count()) === allUnknown, String(allUnknown))
  await page.goto(base + '/review/integrity', { waitUntil: 'networkidle' })
  ok('integrity report clean', await page.locator('.empty__title', { hasText: 'intact' }).isVisible())
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

async function desktopSuite(browser, base) {
  current = 'Desktop'
  console.log('\n' + current)
  const { ctx, page, errors } = await newPage(browser, { width: 1440, height: 900 }, base)
  await page.goto(base + '/workflows/wf-jrt-repair', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const a = await vp(page)
  await page.mouse.move(600, 450)
  await page.mouse.wheel(0, -300)
  await page.waitForTimeout(300)
  const b = await vp(page)
  ok('mouse wheel zooms', b.z > a.z)
  await page.evaluate(() => {
    const el = document.querySelector('.react-flow__pane')
    for (let i = 0; i < 6; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: 12.5, deltaY: 18.25, bubbles: true, cancelable: true, clientX: 600, clientY: 400 }))
  })
  await page.waitForTimeout(300)
  const c = await vp(page)
  ok('trackpad scroll pans without zooming', Math.abs(c.z - b.z) < 0.001 && (c.x !== b.x || c.y !== b.y))
  await page.evaluate(() => {
    const el = document.querySelector('.react-flow__pane')
    for (let i = 0; i < 6; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: -8, ctrlKey: true, bubbles: true, cancelable: true, clientX: 600, clientY: 400 }))
  })
  await page.waitForTimeout(300)
  ok('trackpad pinch zooms', (await vp(page)).z > c.z)
  const nRepair = (await entity(base, 'wf-jrt-repair')).nodes.length
  ok('minimap shows every step', (await page.locator('.react-flow__minimap-node').count()) === nRepair, String(nRepair))
  if (SHOTS) await page.screenshot({ path: join(SHOTS, 'desktop-explorer.png') })
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

async function guideSuite(browser, base) {
  current = 'Reference guide (home, answers, navigation)'
  console.log('\n' + current)
  const all = await content(base)
  // Content answers only: earlier runs against a shared preview database may have left test answers.
  const answers = all.filter((e) => e.type === 'answer' && !e.title.startsWith('E2E '))
  const depts = all.filter((e) => e.type === 'department')
  const { ctx, page, errors } = await newPage(browser, 'iPhone 13', base)
  const vh = page.viewportSize().height

  // Home: one question, one search box, departments, a quiet way to learn. No dashboard.
  await page.goto(base + '/', { waitUntil: 'networkidle' })
  ok('home asks one question', (await page.locator('h1').innerText()) === 'What do you need?')
  const box = await page.locator('.searchbar--home input').boundingBox()
  ok('search box is in the top third of the first screen', box.y + box.height < vh / 3, `y=${Math.round(box.y)}`)
  ok('search input is ≥ 16px (no iOS zoom)', (await page.locator('.searchbar--home input').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))) >= 16)
  ok('no dashboard metrics on home', (await page.locator('.stats, .meter, .routemap, .masthead, .reftile').count()) === 0)
  ok('every department is one tap from home', (await page.locator('.page--home .pick', { hasText: depts[0].title }).count()) === 1 && (await page.locator('section[aria-labelledby="h-depts"] .pick').count()) === depts.length)
  ok('explore & learn is offered, below departments', (await page.locator('section[aria-labelledby="h-explore"] .pick').count()) >= 3)
  const nav = await page.locator('.rail .rail__item').allInnerTexts()
  ok('persistent nav: Home · Search · Toolkit · Explore', nav.map((t) => t.trim()).join() === 'Home,Search,Toolkit,Explore', nav.join())
  ok('reader sees no owner tools', (await page.locator('.topbar__actions, button[aria-label="Capture information"]').count()) === 0)
  const tiny = await page.evaluate(() => [...document.querySelectorAll('.pick, .rail__item, .backbtn, .searchbar--home input')].filter((el) => el.getBoundingClientRect().height < 44).length)
  ok('every target on home is ≥ 44px tall', tiny === 0, String(tiny))

  // Search on home: answers lead.
  await page.locator('.searchbar--home input').fill('out of stock')
  await page.waitForTimeout(300)
  ok('home search: an answer is the first result', (await page.locator('.results .result').first().getAttribute('href')) === '/answers/ans-jrt-out-of-stock')
  ok('home search keeps the query in the URL', await page.waitForURL(/\?q=out/, { timeout: 2000 }).then(() => true, () => false))
  await page.locator('.results .result').first().tap()
  await page.waitForURL(/\/answers\/ans-jrt-out-of-stock/)
  ok('one search + one tap reaches the answer', true)

  // The answer screen: question, trust, answer — in that order, answer in the first screen.
  const a = answers.find((x) => x.id === 'ans-jrt-out-of-stock')
  await page.locator('.answer__q').waitFor()
  ok('answer screen titles the question', (await page.locator('.answer__q').innerText()) === a.title)
  ok('trust stated in words', (await page.locator('.trust').innerText()).includes('Not verified'))
  const ans = await page.locator('.answer__a').boundingBox()
  ok('the answer itself is in the first screen', ans.y < vh * 0.75, `y=${Math.round(ans.y)}`)
  const order = await page.evaluate(() => ['.trust', '.answer__a', '.ablock'].map((q) => document.querySelector(q).getBoundingClientRect().top))
  ok('answer comes before supporting detail', order[0] < order[1] && order[1] < order[2])
  ok('unverified answer shows no customer wording', (await page.locator('.saythis').count()) === 0)
  ok('escalation is always offered', (await page.locator('.ablock--escalate').count()) === 1)
  ok('no dead end: Search and Home at the foot', (await page.locator('.answer__exit a').count()) === 2)
  ok('reader sees no Edit on the answer', (await page.locator('button', { hasText: 'Edit' }).count()) === 0)

  // Back returns to where you were; a deep link with no history goes Home.
  await page.locator('.backbtn').tap()
  await page.waitForURL(/\/\?q=out/)
  ok('Back returns to the search you came from', (await page.locator('.searchbar--home input').inputValue()) === 'out of stock')
  const fresh = await ctx.newPage()
  await fresh.goto(base + '/answers/ans-jrt-trade-in', { waitUntil: 'networkidle' })
  await fresh.locator('.backbtn').tap()
  await fresh.waitForTimeout(400)
  ok('Back from a shared link goes Home, never out of the app', new URL(fresh.url()).pathname === '/')
  await fresh.close()

  // Department path: Home → department → question = 2 taps, for every answer.
  let unreachable = []
  for (const d of depts) {
    await page.goto(base + '/departments/' + d.id, { waitUntil: 'networkidle' })
    const hrefs = await page.locator('.deptqs .pick').evaluateAll((els) => els.map((e) => e.getAttribute('href')))
    for (const x of answers.filter((x) => x.departmentIds.includes(d.id))) if (!hrefs.includes('/answers/' + x.id)) unreachable.push(`${d.id}:${x.id}`)
  }
  ok('every answer is 2 taps from home (department → question)', unreachable.length === 0 && answers.every((x) => x.departmentIds.length > 0), unreachable.join(' '))
  await page.goto(base + '/departments/dept-jr-trades', { waitUntil: 'networkidle' })
  const qTop = (await page.locator('.deptqs').boundingBox()).y
  ok('common questions lead the department page', qTop < vh, `y=${Math.round(qTop)}`)

  // Next steps open the exact step in the field guide, which keeps Home in reach.
  await page.goto(base + '/answers/ans-jrt-out-of-stock', { waitUntil: 'networkidle' })
  await page.locator('.ablock .pick', { hasText: 'Explain the three options' }).tap()
  await page.waitForURL(/wf-jrt-out-of-stock\?node=explain&view=guide/)
  await page.waitForTimeout(600)
  ok('next step opens that step in the field guide', (await page.locator('#g-explain').count()) === 1)
  ok('readers get no map editing', (await page.locator('button[aria-label="Edit workflow map"]').count()) === 0)
  await page.locator('.xbar__home').tap()
  await page.waitForTimeout(400)
  ok('Home is one tap from inside a workflow', new URL(page.url()).pathname === '/')

  // Nothing matches: still a way forward.
  await page.locator('.searchbar--home input').fill('qqqzzz')
  await page.waitForTimeout(300)
  ok('no results still offers departments and a lead', (await page.locator('.nohits .pick').count()) === depts.length && (await page.locator('.nohits').innerText()).includes('Ask a lead'))

  // Full search page ranks answers first too.
  await page.goto(base + '/search?q=trade-in', { waitUntil: 'networkidle' })
  ok('search page: answer ranks first', (await page.locator('.results .result').first().getAttribute('href')) === '/answers/ans-jrt-trade-in')
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()

  // Desktop: the same four destinations as a left rail.
  const dk = await newPage(browser, { width: 1280, height: 800 }, base)
  await dk.page.goto(base + '/', { waitUntil: 'networkidle' })
  const xs = await dk.page.locator('.rail .rail__item').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)))
  ok('desktop: navigation is a vertical left rail', xs.length === 4 && new Set(xs).size === 1, xs.join())
  await dk.ctx.close()

  // Editors: owner tools appear, answers are editable and creatable.
  const ed = await newPage(browser, 'iPhone 13', base)
  await unlockByStorage(ed.page, base)
  await ed.page.goto(base + '/answers/ans-ski-where-to-start', { waitUntil: 'networkidle' })
  await ed.page.waitForTimeout(600)
  ok('editor sees owner tools in the top bar', (await ed.page.locator('.topbar__actions a[href="/review"]').count()) === 1)
  ok('editor can edit an answer', (await ed.page.locator('.answer__owner button', { hasText: 'Edit' }).count()) === 1)
  await ed.page.goto(base + '/add/answer', { waitUntil: 'networkidle' })
  await ed.page.waitForTimeout(500)
  const sheet = ed.page.locator('.sheet').last()
  await sheet.locator('input').first().fill(`${RUN_TAG} where do returns go?`)
  await sheet.locator('textarea').first().fill('Illustrative test answer.')
  await sheet.locator('.btn--primary').last().tap()
  await ed.page.waitForURL(/\/answers\/ans-/, { timeout: 5000 }).catch(() => {})
  await ed.page.locator('.answer__q').waitFor({ timeout: 5000 }).catch(() => {})
  ok('a new answer can be created from Add', /\/answers\/ans-/.test(ed.page.url()) && (await ed.page.locator('.answer__q').innerText()).includes(RUN_TAG), ed.page.url())
  const created = (await content(base)).find((e) => e.type === 'answer' && e.title.includes(RUN_TAG))
  if (created) await api(base, `/api/entities?id=${created.id}`, { method: 'DELETE', headers: { 'x-ops-key': KEY } })
  ok('no console errors (editor)', ed.errors.length === 0, ed.errors.slice(0, 3).join(' | '))
  await ed.ctx.close()
}

async function a11ySuite(browser, base) {
  current = 'Accessibility (axe-core)'
  console.log('\n' + current)
  const axe = require('axe-core').source
  // The app's CSP (correctly) blocks injected inline scripts; only this audit context bypasses it.
  const { ctx, page } = await newPage(browser, 'iPhone 14 Pro', base, { bypassCSP: true })
  for (const r of ['/', '/?q=trade', '/answers', '/answers/ans-jrt-out-of-stock', '/answers/ans-ski-where-to-start', '/explore', '/departments', '/departments/dept-jr-trades', '/workflows', '/workflows/wf-ski-intake?node=has-res', '/workflows/wf-ski-intake?view=guide', '/systems/sys-rental-record', '/glossary', '/review', '/search?q=bsl', '/workflows/wf-jrt-fitting', '/workflows/wf-jrt-fitting?view=map&node=astm', '/review/sources', '/toolkit', '/toolkit/products', '/toolkit/policy']) {
    await page.goto(base + r, { waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    await page.addScriptTag({ content: axe })
    const res = await page.evaluate(async () => {
      // React Flow's internal ARIA live region and the decorative canvas are excluded.
      const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'], resultTypes: ['violations'] })
      return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.nodes.length})`)
    })
    ok(`${r}: no serious/critical WCAG A/AA violations`, res.length === 0, res.join(', '))
  }
  await ctx.close()
}

async function juniorTradeSuite(browser, base) {
  current = 'Junior Trade workflow'
  console.log('\n' + current)
  const all = await content(base)
  const wf = all.find((e) => e.id === 'wf-jrt-fitting')
  ok('field-note workflow is Observed, never Verified', wf && wf.status === 'observed')
  const qs = all.filter((e) => e.type === 'note' && e.id.startsWith('q-jrt-'))
  ok('open questions queued for review', qs.length === 8 && qs.every((q) => !q.resolved), String(qs.length))
  ok('“what does JR mean” is answered', all.find((e) => e.id === 'q-jr-meaning').resolved === true)
  const badLink = structuredClone(wf)
  badLink.nodes.find((n) => n.id === 'tradein').callouts[0].url = 'javascript:alert(1)'
  ok('server refuses unsafe callout links', (await api(base, '/api/entities', jsonPost({ entity: badLink, baseUpdatedAt: wf.updatedAt }))).status === 400)

  const { ctx, page, errors } = await newPage(browser, 'iPhone 14 Pro', base)
  await page.goto(base + '/workflows/wf-jrt-fitting', { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  ok('opens in the step-by-step guide', await page.locator('.guide .stagebar').isVisible())
  ok('eight stages tracked', (await page.locator('.stagebar__seg').count()) === 8)
  await page.locator('.stagebar__seg').nth(6).tap()
  await page.waitForTimeout(900)
  const st7 = await page.locator('#stage-7').boundingBox()
  ok('tapping a stage jumps to it', st7.y < 220, `y=${Math.round(st7.y)}`)
  ok('progress follows the reader', (await page.locator('.stagebar__title').textContent()) === 'ASTM procedure')
  ok('current stage is announced', (await page.locator('.stagebar__seg[aria-current="step"]').getAttribute('aria-label')).startsWith('Stage 7'))
  ok('ASTM steps marked safety-critical', (await page.locator('.guidestep--critical').count()) === 5)
  ok('pro tip labelled as a field note', await page.locator('#g-checkin-appt .callout--tip', { hasText: 'height and weight' }).isVisible())
  const est = await page.locator('.callout--estimate').allTextContents()
  ok('prices labelled as unverified estimates', est.length === 2 && est.every((t) => /Employee-reported/i.test(t) && /Unverified/i.test(t)) && est.some((t) => t.includes('$45')) && est.some((t) => t.includes('$100')))
  const link = page.locator('#g-tradein .callout--published a.callout__link')
  ok(
    'published policy links out safely',
    (await link.getAttribute('href')) === 'https://www.epicmountaingear.com/pages/junior-trade' && (await link.getAttribute('target')) === '_blank' && /noopener/.test(await link.getAttribute('rel')),
  )
  ok('ski sizing figure describes each band', /Beginner: collarbone to chin; Intermediate: chin to nose; Advanced: nose to top of head/.test(await page.locator('#g-ski-size svg[role="img"]').getAttribute('aria-label')))
  const embeds = page.locator('.embed')
  ok('out-of-stock playbook shown for boots and skis', (await embeds.count()) === 2)
  await embeds.first().locator('summary').tap()
  await page.waitForTimeout(300)
  ok('playbook lists the three options', (await embeds.first().locator('.embed__step--step').count()) === 4 && (await embeds.first().locator('.embed__label', { hasText: 'C · Purchase new equipment' }).isVisible()))
  ok('glossary terms link inside the guide', (await page.locator('.guide a.gloss', { hasText: 'ASTM' }).count()) > 0)

  await page.goto(base + '/workflows/wf-jrt-fitting?view=map', { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const overlaps = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.edgelabel')].map((e) => [e.textContent, e.getBoundingClientRect()])
    const hits = []
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, r] = boxes[i]
        const [b, q] = boxes[j]
        if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) hits.push(`${a}/${b}`)
      }
    return hits
  })
  ok('map branch labels never collide', overlaps.length === 0, overlaps.join(', '))
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

async function privateSuite(browser) {
  current = 'Private mode'
  console.log('\n' + current)
  const srv = await startServer(5199, { OPS_PRIVATE: '1', OPS_READ_KEY: READ_KEY })
  try {
    const base = srv.base
    const get = (path, headers = {}) => fetch(base + path, { headers })
    const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })

    // Anonymous: nothing protected, by any route.
    for (const path of ['/api/content', '/api/versions?id=wf-ski-intake', '/api/entities?deleted=1'])
      ok(`anonymous ${path} refused`, (await get(path)).status === 401)
    ok('forged session cookie refused', (await get('/api/content', { cookie: 'ops_read=forged' })).status === 401)
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const up = await api(base, '/api/images', jsonPost({ dataUrl: 'data:image/png;base64,' + png, width: 1, height: 1 }))
    ok('images refused without a session', (await fetch(`${base}/api/images?id=${up.body.image.id}`)).status === 401)
    ok('a missing image is refused the same way (no existence oracle)', (await get('/api/images?id=does-not-exist')).status === 401)
    const health = await (await get('/api/health')).json()
    ok('health reveals no content', Object.keys(health).sort().join() === 'editingConfigured,ok,private')

    // Read-only key: reads, never writes.
    const asReader = await get('/api/content', { 'x-ops-key': READ_KEY })
    const readerBody = await asReader.json()
    ok('read key reads content, not editable', asReader.status === 200 && readerBody.editable === false && readerBody.entities.length > 0)
    ok('content is never stored by caches', /no-store/.test(asReader.headers.get('cache-control') || ''))
    ok('read key can read history', (await get('/api/versions?id=wf-ski-intake', { 'x-ops-key': READ_KEY })).status === 200)
    const wf = readerBody.entities.find((e) => e.id === 'gl-fleet')
    ok('read key cannot save', (await post('/api/entities', { entity: { ...wf, notes: 'reader' }, baseUpdatedAt: wf.updatedAt }, { 'x-ops-key': READ_KEY })).status === 401)
    ok('read key cannot delete', (await fetch(`${base}/api/entities?id=gl-fleet`, { method: 'DELETE', headers: { 'x-ops-key': READ_KEY } })).status === 401)
    ok('read key cannot upload', (await post('/api/images', { dataUrl: 'data:image/png;base64,' + png }, { 'x-ops-key': READ_KEY })).status === 401)
    const unlockRead = await post('/api/auth', { key: READ_KEY, remember: false })
    ok('read key unlock reports role "read"', unlockRead.status === 200 && (await unlockRead.json()).role === 'read')
    const readCookie = (unlockRead.headers.getSetCookie?.() || [])[0] || ''
    ok('"don’t remember" gives a session-only cookie', /HttpOnly/.test(readCookie) && !/Max-Age/.test(readCookie))
    const jar = { cookie: readCookie.split(';')[0] }
    ok('read session reads', (await get('/api/content', jar)).status === 200)
    ok('read session cannot write', (await post('/api/entities', { entity: { ...wf, notes: 'cookie' }, baseUpdatedAt: wf.updatedAt }, jar)).status === 401)
    const afterReader = await (await get('/api/content', { 'x-ops-key': KEY })).json()
    ok('nothing a reader sent was saved', afterReader.entities.find((e) => e.id === 'gl-fleet').notes !== 'reader')

    // Edit key: still a full editor.
    const unlockEdit = await post('/api/auth', { key: KEY })
    ok('edit key unlock reports role "edit"', (await unlockEdit.json()).role === 'edit')
    const saved = await post('/api/entities', { entity: { ...wf, notes: 'editor' }, baseUpdatedAt: wf.updatedAt }, { 'x-ops-key': KEY })
    ok('edit key saves', saved.status === 200)
    const lockRes = await fetch(base + '/api/auth', { method: 'DELETE' })
    ok('locking clears the browser cache too', lockRes.headers.get('clear-site-data') === '"cache"')

    // Reader in the browser, not remembered: nothing protected left on the device.
    {
      const { ctx, page, errors } = await newPage(browser, 'iPhone 14 Pro', base)
      await page.goto(base + '/', { waitUntil: 'networkidle' })
      ok('lock screen instead of content', await page.locator('h1', { hasText: 'This atlas is private' }).isVisible())
      ok('lock screen says EMO is unofficial', await page.locator('.disclaimer', { hasText: 'Unofficial personal reference tool' }).isVisible())
      ok('page is marked noindex', (await page.locator('meta[name="robots"]').getAttribute('content'))?.includes('noindex'))
      await page.locator('button', { hasText: 'Use a key instead' }).tap()
      await page.locator('#edit-key').fill(READ_KEY)
      await page.locator('label.check input').uncheck()
      await page.locator('form .btn--primary.btn--block').tap()
      await page.waitForTimeout(1500)
      ok('read key opens the atlas', await page.locator('.ask__title').isVisible())
      ok('reader is not an editor (no owner tools)', (await page.locator('.topbar__actions').count()) === 0)
      const stored = await page.evaluate(() => ({ key: localStorage.getItem('ops.editKey'), cache: localStorage.getItem('ops.cache.v1'), trusted: localStorage.getItem('ops.trusted') }))
      ok('read key is never stored', stored.key === null)
      ok('not remembered: no offline copy written', stored.cache === null && stored.trusted === null)
      const write = await page.evaluate(async () => (await fetch('/api/entities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"entity":{}}' })).status)
      ok('reader’s browser cannot write', write === 401)
      ok('unofficial note shown in the app', await page.locator('.disclaimer').first().isVisible())
      await page.goto(base + '/explore', { waitUntil: 'networkidle' })
      await page.locator('button', { hasText: 'Lock this device' }).tap()
      await page.waitForTimeout(800)
      ok('reader can lock the device', await page.locator('h1', { hasText: 'This atlas is private' }).isVisible())
      ok('locking ends the reader’s session', (await page.evaluate(async () => (await fetch('/api/content')).status)) === 401)
      ok('no console errors (reader)', errors.length === 0, errors.slice(0, 3).join(' | '))
      await ctx.close()
    }

    // Editor in the browser, remembered: offline copy kept, cleared on lock.
    {
      const { ctx, page, errors } = await newPage(browser, 'iPhone 14 Pro', base)
      await page.goto(base + '/', { waitUntil: 'networkidle' })
      await page.locator('button', { hasText: 'Use a key instead' }).tap()
      await page.locator('#edit-key').fill(KEY)
      await page.locator('form .btn--primary.btn--block').tap()
      await page.waitForTimeout(1500)
      ok('unlocking loads the atlas', await page.locator('.ask__title').isVisible())
      ok('editor is unlocked', await page.locator('button[aria-label="Signed in — tap to sign out"]').isVisible())
      const imgOk = await page.evaluate(async (id) => (await fetch('/api/images?id=' + id)).status, up.body.image.id)
      ok('read session cookie lets images load (no key in URLs)', imgOk === 200)
      ok('remembered device keeps an offline copy', (await page.evaluate(() => localStorage.getItem('ops.cache.v1'))) !== null)
      page.once('dialog', (d) => d.accept())
      await page.locator('button[aria-label="Signed in — tap to sign out"]').tap()
      await page.waitForTimeout(800)
      ok('locking shows the lock screen again', await page.locator('h1', { hasText: 'This atlas is private' }).isVisible())
      const after = await page.evaluate(async () => (await fetch('/api/content')).status)
      ok('locking ends the read session', after === 401)
      const left = await page.evaluate(() => ['ops.cache.v1', 'ops.editKey', 'ops.trusted', 'ops.recent.v1'].filter((k) => localStorage.getItem(k) !== null))
      ok('locking removes the key and every cached copy', left.length === 0, left.join())
      ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
      await ctx.close()
    }
  } finally {
    srv.stop()
  }
}

/* ------------------------------------------------------------------ */
async function passkeySuite(browser) {
  current = 'Owner sign-in (passkeys)'
  console.log('\n' + current)
  // WebAuthn needs a real host name: passkeys are bound to "localhost", never an IP.
  const dir = mkdtempSync(join(tmpdir(), 'ops-e2e-pk-'))
  let srv = await startServer(5197, { OPS_PRIVATE: '1' }, { dir, keepDir: true, host: 'localhost' })
  const base = srv.base
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  page.on('console', (m) => m.type() === 'error' && !/401 \(Unauthorized\)|409 \(Conflict\)/.test(m.text()) && errors.push(m.text()))
  // A virtual Face ID: a platform authenticator that verifies the user automatically.
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  try {
    // Before setup: the sign-in screen says how to set it up, and still offers a key.
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    ok('private site opens on the sign-in screen', await page.locator('h1', { hasText: 'This atlas is private' }).isVisible())
    ok('before setup it points to the setup link', (await page.locator('.signin').innerText()).includes('setup link'))
    ok('a key is still offered as a fallback', await page.locator('button', { hasText: 'Use a key instead' }).isVisible())

    // A one-time setup link (minted here with the edit key; in production it is created for the owner).
    const mint = await fetch(base + '/api/passkey', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ops-client': '1', 'x-ops-key': KEY }, body: '{"action":"setup-link"}' })
    const { token } = await mint.json()
    await page.goto(`${base}/#enroll=${token}`, { waitUntil: 'networkidle' })
    ok('setup link opens the setup screen', await page.locator('h1', { hasText: 'Set up sign-in' }).isVisible())
    ok('the token is removed from the address bar at once', !page.url().includes(token))
    await page.locator('button', { hasText: 'Set up sign-in' }).tap()
    await page.locator('.ask__title').waitFor({ timeout: 10000 })
    ok('after Face ID: straight to Home', (await page.locator('h1').innerText()) === 'What do you need?')
    ok('signed in as an editor (owner tools shown)', await page.locator('button[aria-label="Signed in — tap to sign out"]').isVisible())
    const stored = await page.evaluate(() => Object.keys(localStorage))
    ok('no key is stored on the device', !stored.includes('ops.editKey'), stored.join())
    const cookies = await ctx.cookies(base + '/api/content') // the session lives on /api only
    const owner = cookies.find((c) => c.name === 'ops_owner')
    ok('session cookie: HttpOnly, SameSite=Strict, ~400 days', owner && owner.httpOnly && owner.sameSite === 'Strict' && owner.expires * 1000 - Date.now() > 390 * 86400_000)
    const reuse = await fetch(base + '/api/passkey', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ops-client': '1' }, body: JSON.stringify({ action: 'register-options', token }) })
    ok('the setup link works only once', reuse.status === 401)

    // Stays signed in: a new visit, and a server restart (a new deployment) both open on Home.
    await page.goto(base + '/explore', { waitUntil: 'networkidle' })
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    ok('a new visit opens directly on Home', await page.locator('.ask__title').isVisible())
    // (Leave the page first: the dev server's live-reload client would otherwise reload it mid-test.)
    await page.goto('about:blank')
    srv.stop()
    srv = await startServer(5197, { OPS_PRIVATE: '1' }, { dir, keepDir: true, host: 'localhost' })
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    ok('still signed in after a restart / redeploy', await page.locator('.ask__title').isVisible() && (await page.locator('.topbar__actions').count()) === 1)

    // Writes through the session, only from the app itself.
    const write = await page.evaluate(async () => {
      const all = (await (await fetch('/api/content')).json()).entities
      const g = all.find((e) => e.id === 'gl-fleet')
      const body = (notes) => JSON.stringify({ entity: { ...g, notes }, baseUpdatedAt: g.updatedAt })
      const bare = await fetch('/api/entities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body('no header') })
      const app = await fetch('/api/entities', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ops-client': '1' }, body: body('passkey edit') })
      return { bare: bare.status, app: app.status }
    })
    ok('owner can save from the app', write.app === 200)
    ok('a write without the app header is refused (CSRF)', write.bare === 401)
    const cross = await fetch(base + '/api/entities?id=gl-fleet', { method: 'DELETE', headers: { 'x-ops-client': '1', origin: 'https://evil.example', cookie: `ops_owner=${owner.value}` } })
    ok('a cross-site write with the session cookie is refused', cross.status === 401)

    // Devices list and sign-out.
    await page.goto(base + '/explore', { waitUntil: 'networkidle' })
    ok('Explore lists the passkey for this device', (await page.locator('.passkeys__item', { hasText: 'This device' }).count()) === 1)
    page.once('dialog', (d) => d.accept())
    await page.locator('button', { hasText: 'Sign out' }).tap()
    await page.locator('h1', { hasText: 'This atlas is private' }).waitFor()
    ok('sign out returns to the sign-in screen, at Home', new URL(page.url()).pathname === '/')
    ok('signed out: content refused', (await page.evaluate(async () => (await fetch('/api/content')).status)) === 401)
    ok('signed out: no offline copy left', (await page.evaluate(() => localStorage.getItem('ops.cache.v1'))) === null)

    // Sign back in with one tap.
    await page.getByRole('button', { name: 'Sign in', exact: true }).tap()
    await page.locator('.ask__title').waitFor({ timeout: 10000 })
    ok('one tap + Face ID signs back in, onto Home', await page.locator('.ask__title').isVisible())

    // Removing a passkey signs it out everywhere.
    await page.goto(base + '/explore', { waitUntil: 'networkidle' })
    page.once('dialog', (d) => d.accept())
    await page.locator('.passkeys__item button', { hasText: 'Remove' }).tap()
    await page.locator('h1', { hasText: 'This atlas is private' }).waitFor()
    const stale = await fetch(base + '/api/content', { headers: { cookie: `ops_owner=${owner.value}` } })
    ok('a removed passkey’s sessions stop working', stale.status === 401)

    // Setup without opening the link (a Home Screen app can't receive links): paste the code or the link.
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    await page.locator('#setup-code').waitFor()
    ok('not set up: the sign-in screen offers a setup-code field', await page.locator('#setup-code').isVisible())
    const fresh = await (await fetch(base + '/api/passkey', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-ops-client': '1', 'x-ops-key': KEY }, body: '{"action":"setup-link"}' })).json()
    await page.locator('#setup-code').fill('nope-not-a-real-code-123')
    await page.locator('.setupcode button').tap()
    await page.locator('.setupcode .error-text').waitFor()
    ok('a wrong code is refused with a readable message', (await page.locator('.setupcode .error-text').innerText()).includes('expired or was already used'))
    await page.locator('#setup-code').fill(`${base}/#enroll=${fresh.token}`)
    await page.locator('.setupcode button').tap()
    await page.locator('.ask__title').waitFor({ timeout: 10000 })
    ok('pasting the whole setup link creates the passkey and opens Home', await page.locator('button[aria-label="Signed in — tap to sign out"]').isVisible())
    ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  } finally {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {})
    await ctx.close()
    srv.stop()
    rmSync(dir, { recursive: true, force: true })
  }
}


/** axe-core on the page as it stands (the context must be opened with bypassCSP). */
async function a11yCheck(page, label) {
  await page.addScriptTag({ content: require('axe-core').source })
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'], resultTypes: ['violations'] })
    return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.nodes.length})`)
  })
  ok(`${label}: no serious/critical WCAG A/AA violations`, res.length === 0, res.join(', '))
}

async function toolkitSuite(browser, base) {
  current = 'JR Trades toolkit'
  console.log('\n' + current)
  // The catalog is owner-only; nothing anonymous or read-only reaches it.
  ok('catalog refused without the owner', (await api(base, '/api/products')).status === 401)
  if (READ_KEY) ok('catalog refused to the read key', (await api(base, '/api/products', { headers: { 'x-ops-key': READ_KEY } })).status === 401)

  const { ctx, page, errors } = await newPage(browser, 'iPhone SE', base, { bypassCSP: true })
  try {
    await page.goto(base + '/toolkit', { waitUntil: 'networkidle' })
    ok('Toolkit is one tap away in the bottom bar', await page.locator('.rail__item', { hasText: 'Toolkit' }).isVisible())
    ok('an empty quote shows no total bar', (await page.locator('.tk-bar').count()) === 0)
    const addLine = async (cat, cond, price, name) => {
      await page.getByRole('button', { name: 'Add equipment' }).tap()
      await page.locator('.tk-pick__opt', { hasText: new RegExp(`^${cat}$`) }).first().tap()
      await page.locator('.tk-pick__opt', { hasText: new RegExp(`^${cond}$`) }).tap()
      await page.locator('#line-price').fill(price)
      if (name) await page.locator('#line-name').fill(name)
      await page.locator('.tk-sheet__foot .btn--primary').tap()
    }
    // The example quote, entered by hand — no catalog needed.
    await addLine('Ski boots', 'Used', '50')
    await addLine('Skis', 'New', '195', 'Salomon QST skis')
    await page.getByRole('button', { name: 'Add a trade-in' }).tap()
    await page.locator('.tk-pick__opt', { hasText: /^Ski boots$/ }).first().tap()
    await page.locator('.tk-pick__opt', { hasText: 'New from us' }).tap()
    await page.locator('.tk-pick__opt', { hasText: 'Years 1–2' }).tap()
    await page.locator('#trade-original').fill('60')
    ok('policy credit is calculated live (50% of $60)', (await page.locator('.tk-credit__amt').innerText()) === '−$30.00')
    await page.locator('.tk-sheet__foot .btn--primary').tap()
    await page.getByRole('button', { name: 'Add a trade-in' }).tap()
    await page.locator('.tk-pick__opt', { hasText: /^Skis$/ }).first().tap()
    await page.locator('.tk-pick__opt', { hasText: 'Elsewhere' }).tap()
    await page.locator('#trade-original').fill('100')
    ok('unknown eligibility is flagged, not guessed', (await page.locator('.tk-credit--unresolved').count()) === 1)
    await page.getByRole('button', { name: 'Enter a verified credit' }).tap()
    await page.locator('#trade-manual').fill('50')
    await page.locator('.tk-sheet__foot .btn--primary').tap()
    ok('example quote totals $165.00', (await page.getByTestId('quote-total').innerText()) === '$165.00')
    const sub = await page.locator('.tk-bar__sub').innerText()
    ok('subtotal $245.00 and credits $80.00 shown', sub.includes('$245.00') && sub.includes('$80.00'), sub)
    ok('no horizontal scroll at 320 px', !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)))

    // Survives a reload mid-conversation.
    await page.reload({ waitUntil: 'networkidle' })
    ok('the quote survives a reload', (await page.getByTestId('quote-total').innerText()) === '$165.00')

    // Parent View: clean, no editing controls, no internal detail.
    await page.getByRole('button', { name: 'Show Parent' }).tap()
    await page.locator('.pv').waitFor()
    ok('Parent View shows the estimated out-of-pocket', (await page.getByTestId('parent-total').innerText()) === '$165.00')
    const pvText = await page.locator('.pv').innerText()
    ok('Parent View is labelled an unofficial estimate before tax', /Unofficial estimate, before tax/.test(pvText))
    ok('Parent View hides internal detail', !/Verified credit|50% of|Catalog|Needs a verified|Years 1–2/.test(pvText))
    ok('Parent View has no editing controls', (await page.locator('.pv .tk-add, .pv .tk-line, .pv input').count()) === 0)
    ok('Parent View is not a URL', new URL(page.url()).pathname === '/toolkit' && !new URL(page.url()).search)
    await page.getByRole('button', { name: 'Edit quote' }).tap()
    ok('Edit quote returns to the builder', (await page.locator('.pv').count()) === 0 && (await page.locator('.tk-bar').isVisible()))

    // Two packages: trade-ins carry over.
    await page.getByRole('button', { name: /Compare a second package/ }).tap()
    await page.locator('.tk-line', { hasText: 'Salomon' }).tap()
    await page.locator('#line-price').fill('275')
    await page.locator('.tk-sheet__foot .btn--primary').tap()
    const opts = await page.locator('.tk-option__total').allInnerTexts()
    ok('two options keep the trade-in credits', opts.join() === '$165.00,$245.00', opts.join())
    await page.getByRole('button', { name: 'Show Parent' }).tap()
    ok('Parent View compares both options', (await page.locator('.pv-card').count()) === 2 && /is \$80\.00 more/.test(await page.locator('.pv-compare').innerText()))
    await a11yCheck(page, 'Parent View')
    page.once('dialog', (d) => d.accept())
    await page.getByRole('dialog').getByRole('button', { name: 'New quote' }).tap()
    ok('New quote starts fresh', (await page.locator('.pv').count()) === 0 && (await page.locator('.tk-bar').count()) === 0)
    await a11yCheck(page, 'Quote builder')
    ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))
  } finally {
    await ctx.close()
  }

  // Owner: catalog import → product picked into a quote in one tap.
  const own = await newPage(browser, 'iPhone 14 Pro', base)
  try {
    const imp = await api(base, '/api/products', jsonPost({ import: [{ brand: RUN_TAG, model: 'Test Ski', category: 'Skis', condition: 'new', size: '130', priceCents: 12345 }] }))
    ok('owner can import products', imp.status === 200 && imp.body.added + imp.body.updated === 1)
    await unlockByStorage(own.page, base)
    await own.page.goto(base + '/toolkit/products', { waitUntil: 'networkidle' })
    await own.page.locator('input[aria-label="Search products"]').fill(RUN_TAG)
    ok('product lookup finds it as you type', (await own.page.locator('.tk-prod', { hasText: 'Test Ski' }).count()) === 1)
    await own.page.locator('.tk-prod__add').first().tap()
    await own.page.goto(base + '/toolkit', { waitUntil: 'networkidle' })
    ok('one tap puts a catalog product into the quote', (await own.page.getByTestId('quote-total').innerText()) === '$123.45')
    ok('no console errors (owner)', own.errors.length === 0, own.errors.slice(0, 3).join(' | '))
  } finally {
    await own.ctx.close()
  }
}

async function screeningSuite(browser, base) {
  current = 'Equipment screening'
  console.log('\n' + current)
  // Owner-only reference: nothing anonymous or read-only reaches it.
  ok('screening reference refused without the owner', (await api(base, '/api/screening')).status === 401)
  if (READ_KEY) ok('screening reference refused to the read key', (await api(base, '/api/screening', { headers: { 'x-ops-key': READ_KEY } })).status === 401)

  // Test records, clearly tagged (never real manufacturer data).
  const mfr = RUN_TAG
  const src = { title: `${RUN_TAG} test list`, authorized: true }
  const today = new Date().toISOString().slice(0, 10)
  const season = (await api(base, '/api/screening', { headers: { 'x-ops-key': KEY } })).body
  const s = season.settings?.season || (() => { const d = new Date(); const y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}` })()
  const imp = await api(base, '/api/screening', jsonPost({ import: { season: s, listStatus: 'indemnified', source: src, verifiedOn: today, rows: [{ manufacturer: mfr, model: 'Listed One', aliases: ['LO1'], indemnification: 'indemnified' }] } }))
  ok('owner imports a manufacturer list', imp.status === 200 && imp.body.added + imp.body.updated === 1)
  const red = await api(base, '/api/screening', jsonPost({ record: { kind: 'binding', manufacturer: mfr, model: 'Reject Two', aliases: [], commonReject: true, distinguishing: 'Test record', seasons: [{ season: s, indemnification: 'not-indemnified', eligibility: 'ineligible', rejectionReason: 'Test reason', source: src, policySource: src, verifiedOn: today }] } }))
  ok('owner saves a binding record', red.status === 200)
  await api(base, '/api/screening', jsonPost({ record: { kind: 'boot', topic: 'toe-lug', condition: 'unacceptable', title: `${RUN_TAG} toe lug`, photos: [], criterion: 'Test criterion', source: src, verifiedOn: today } }))

  const { ctx, page, errors } = await newPage(browser, 'iPhone SE', base, { bypassCSP: true })
  try {
    await unlockByStorage(page, base)
    await page.goto(base + '/toolkit/bindings', { waitUntil: 'networkidle' })
    ok('tool strip links every toolkit tool', (await page.locator('.tk-tool').allInnerTexts()).map((t) => t.trim()).join() === 'Quote,Screen,Bindings,Rejects,Boots')
    await page.locator('input[aria-label="Search bindings"]').fill('LO1')
    ok('instant search finds a binding by alias', (await page.locator('.scr-row', { hasText: 'Listed One' }).count()) === 1)
    ok('confirmed indemnified shows GREEN', (await page.locator('.scr-row.sig--green', { hasText: 'Listed One' }).count()) === 1)
    await page.locator('input[aria-label="Search bindings"]').fill('zzq no such binding')
    const nf = await page.locator('.scr-notfound').innerText()
    ok('no result is AMBER and never called non-indemnified', /does not mean it is non-indemnified/.test(nf) && (await page.locator('.scr-notfound .sig--amber').count()) === 1)
    await page.locator('input[aria-label="Search bindings"]').fill('Reject Two')
    await page.locator('.scr-row', { hasText: 'Reject Two' }).tap()
    await page.locator('.sig-panel').waitFor()
    ok('binding detail shows RED with the reason', (await page.locator('.sig-panel').getAttribute('data-signal')) === 'red' && /Test reason/.test(await page.locator('.sig-panel').innerText()))
    ok('indemnification and eligibility shown separately', (await page.locator('.scr-factrow__k').allInnerTexts()).map((t) => t.toLowerCase()).join() === 'indemnification,jr trades eligibility')
    await a11yCheck(page, 'Binding detail')
    ok('no horizontal scroll at 320 px (binding)', !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)))

    await page.goto(base + '/toolkit/rejects', { waitUntil: 'networkidle' })
    ok('common rejects gallery shows the confirmed reject', (await page.locator('.scr-card', { hasText: 'Reject Two' }).count()) === 1)

    // The checklist: a red binding allows (and suggests) ineligible; continue is blocked.
    await page.goto(base + '/toolkit/screen', { waitUntil: 'networkidle' })
    await page.locator('input[aria-label="Find the binding"]').fill('Reject Two')
    await page.locator('.scr-bstep .scr-row', { hasText: 'Reject Two' }).tap()
    const outcome = (label) => page.locator('.scr-outcome', { hasText: label })
    ok('ineligible available with a verified basis', await outcome('Ineligible under verified program policy').isEnabled())
    ok('continue blocked while a rejection stands', await outcome('Continue required inspection').isDisabled())
    await page.getByRole('button', { name: 'Change binding' }).tap()
    await page.getByRole('button', { name: 'Not in the reference' }).tap()
    ok('a binding not found is never grounds to reject', await outcome('Ineligible under verified program policy').isDisabled())
    await page.getByRole('button', { name: 'Change binding' }).tap()
    await page.getByRole('button', { name: 'No bindings' }).tap()
    for (const g of await page.locator('.scr-check-row').all()) await g.locator('.scr-answer--ok').tap()
    ok('everything clear allows continue', await outcome('Continue required inspection').isEnabled())
    await page.locator('.scr-check-row', { hasText: 'Toe lug' }).locator('.scr-answer--fail').tap()
    ok('a fail against a verified criterion allows ineligible', await outcome('Ineligible under verified program policy').isEnabled())
    await page.locator('.scr-check-row', { hasText: 'Heel lug' }).locator('.scr-answer--fail').tap()
    ok('a fail without a verified criterion is flagged for a technician', /no verified unacceptable criterion/i.test(await page.locator('.scr-check-row', { hasText: 'Heel lug' }).innerText()))
    await outcome('Hold for technician review').tap()
    ok('the outcome is recorded', /Hold for technician review/.test(await page.locator('.scr-result').innerText()))
    await page.reload({ waitUntil: 'networkidle' })
    ok('the screening survives a reload', (await page.locator('.scr-result').count()) === 1)
    ok('no horizontal scroll at 320 px (screening)', !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)))
    await a11yCheck(page, 'Screening checklist')
    await page.goto(base + '/toolkit/boots', { waitUntil: 'networkidle' })
    ok('boot guide groups references by condition', (await page.locator('.scr-cond.sig--red', { hasText: `${RUN_TAG} toe lug` }).count()) === 1)
    await a11yCheck(page, 'Boot inspection guide')
    ok('no console errors (screening)', errors.length === 0, errors.slice(0, 3).join(' | '))
  } finally {
    await ctx.close()
  }
}


/* ------------------------------------------------------------------ */
/* Programs & seasons                                                  */
/* ------------------------------------------------------------------ */
async function programsSuite(browser, base) {
  current = 'Programs & seasons'
  console.log('\n' + current)
  const denver = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  const day = (n) => denver(new Date(Date.now() + n * 86400000))
  const today = day(0)
  const tag = RUN_TAG.replace(/\s+/g, '-').toLowerCase()
  const now = new Date().toISOString()
  const base0 = { type: 'program', status: 'unverified', createdAt: now, updatedAt: now, departmentIds: [], sourceIds: [] }
  const promo = {
    ...base0,
    id: `prog-${tag}-promo`,
    title: `${RUN_TAG} flash sale`,
    kind: 'promotion',
    terms: [{ id: 'now', label: 'This week', from: day(-1), to: day(1), rules: ['10% off'], exclusions: [], status: 'verified', source: 'E2E memo' }],
  }
  // Season prep: a window that opens in 10 days, with last year's terms only.
  const md = (d) => d.slice(5)
  const seasonal = {
    ...base0,
    id: `prog-${tag}-season`,
    title: `${RUN_TAG} winter program`,
    kind: 'seasonal',
    recurStart: md(day(10)),
    recurEnd: md(day(40)),
    terms: [{ id: 'last', label: 'Last season', from: day(-355), to: day(-325), rules: ['Old rule'], exclusions: [], status: 'verified', source: 'E2E memo' }],
  }
  const ans = {
    type: 'answer',
    id: `ans-${tag}-promo`,
    title: `${RUN_TAG} is the flash sale on?`,
    status: 'verified',
    source: 'E2E memo',
    answer: 'Yes, 10% off this week.',
    aka: [],
    departmentIds: ['dept-ski'],
    programIds: [promo.id],
    links: [],
    createdAt: now,
    updatedAt: now,
  }
  const created = []
  try {
    const bad = await api(base, '/api/entities', jsonPost({ entity: { ...promo, terms: [{ ...promo.terms[0], source: undefined, sourceIds: ['src-starter'] }] } }))
    ok('server refuses a Verified term backed only by an unauthorized source', bad.status === 400 && /authorized/.test(bad.body?.error || ''), bad.body?.error)
    for (const e of [promo, seasonal, ans]) {
      const r = await api(base, '/api/entities', jsonPost({ entity: e }))
      ok(`creates ${e.type} ${e.id.slice(-6)}`, r.status === 200, r.body?.error)
      if (r.status === 200) created.push(e.id)
    }

    const { ctx, page, errors } = await newPage(browser, 'iPhone SE', base)
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    const row = page.locator('.homesec', { hasText: 'Happening now' }).locator('.pick', { hasText: promo.title })
    ok('Home → Happening now lists a running promotion', await row.isVisible())
    ok('…with its state and end in words', /Running now/.test(await row.innerText()) && /Ends tomorrow/.test(await row.innerText()))
    const seasonRow = page.locator('.homesec', { hasText: 'Happening now' }).locator('.pick', { hasText: seasonal.title })
    ok('a season opening within its lead time shows as awaiting verification', /Awaiting verification/.test(await seasonRow.innerText().catch(() => '')))

    await page.goto(base + `/programs/${seasonal.id}`, { waitUntil: 'networkidle' })
    ok('program screen: no current terms → awaiting, last season fenced off', (await page.locator('.trust', { hasText: 'Awaiting verification' }).isVisible()) && (await page.locator('.lastseason summary', { hasText: 'last season, not current policy' }).isVisible()))
    await a11yCheck(page, 'Program screen')

    await page.goto(base + `/answers/${ans.id}`, { waitUntil: 'networkidle' })
    ok('a verified answer about a verified running promotion reads Verified', (await page.locator('.trust__label').first().innerText()) === 'Verified')
    const p1 = await entity(base, promo.id)
    await api(base, '/api/entities', jsonPost({ entity: { ...p1, terms: [{ ...p1.terms[0], status: 'unverified' }] }, baseUpdatedAt: p1.updatedAt }))
    await page.goto(base + `/answers/${ans.id}`, { waitUntil: 'networkidle' })
    ok('weakest link: unconfirmed program terms make the answer Not verified', (await page.locator('.trust__label').first().innerText()) === 'Not verified')
    ok('…and it says why', await page.locator('.trust', { hasText: 'Relies on' }).isVisible())
    ok('…and holds back the customer wording', (await page.locator('.saythis').count()) === 0)
    ok('no console errors (reader)', errors.length === 0, errors.join(' | '))
    await ctx.close()

    // Owner: season prep from Review, then edit and compare.
    const ed = await newPage(browser, 'iPhone 13', base)
    await unlockByStorage(ed.page, base)
    await ed.page.goto(base + '/review/season', { waitUntil: 'networkidle' })
    const item = ed.page.locator('.seasonq__item', { hasText: seasonal.title })
    ok('Review → Season prep lists the program', await item.isVisible())
    await item.locator('button', { hasText: 'Start' }).click()
    await ed.page.waitForURL(`**/programs/${seasonal.id}`)
    await ed.page.waitForTimeout(400)
    const after = await entity(base, seasonal.id)
    const draft = after.terms.find((t) => t.id !== 'last')
    ok('season prep adds an unverified draft copied from last season', draft && draft.status === 'unverified' && draft.rules[0] === 'Old rule' && draft.from === `${day(10).slice(0, 4)}-${seasonal.recurStart}`)
    ok('…and leaves last season untouched', after.terms.find((t) => t.id === 'last').status === 'verified')
    // The draft editor opens on the program screen after starting from the program page; from Review we open it here.
    await ed.page.reload({ waitUntil: 'networkidle' })
    ok('program shows the draft as awaiting verification', await ed.page.locator('.trust', { hasText: 'Awaiting verification' }).first().isVisible())
    await ed.page.locator('.program__current button', { hasText: 'Edit these terms' }).click()
    await ed.page.fill('#t-rules', 'Old rule\nNew rule')
    await ed.page.selectOption('#t-status', 'verified')
    await ed.page.fill('#t-source', 'E2E memo')
    await ed.page.locator('button', { hasText: 'Save terms' }).click()
    await ed.page.waitForTimeout(600)
    const final = await entity(base, seasonal.id)
    ok('owner verifies the draft in the term editor', final.terms.find((t) => t.id === draft.id)?.status === 'verified')
    await ed.page.reload({ waitUntil: 'networkidle' })
    ok('…then it is coming up, not awaiting', await ed.page.locator('.trust', { hasText: 'Coming up' }).isVisible())
    const cmp = ed.page.locator('#compare')
    ok('compare seasons shows the added rule', /New rule/.test(await cmp.innerText()) && (await cmp.locator('.diff--add').count()) === 1)
    ok('no console errors (owner)', ed.errors.length === 0, ed.errors.join(' | '))
    await ed.ctx.close()
  } finally {
    for (const id of created) await api(base, `/api/entities?id=${id}`, { method: 'DELETE', headers: { 'x-ops-key': KEY } })
  }
}

async function perksSuite(browser, base) {
  current = 'Employee perks'
  console.log('\n' + current)
  // Employee-only, even on a public atlas: nothing reaches a visitor without a credential.
  const anon = await fetch(base + '/api/perks')
  ok('perks refused without signing in (even when the atlas is public)', anon.status === 401)
  const list = await api(base, '/api/perks', { headers: { 'x-ops-key': KEY } })
  ok('owner loads the categories', list.status === 200 && list.body.categories.length >= 1)
  const content = await api(base, '/api/content')
  ok('perks are never part of the atlas content', content.status !== 200 || !JSON.stringify(content.body).includes('"kind":"perk"'))

  // A clearly tagged test perk (never real benefit data); archived again at the end.
  const cat = list.body.categories.find((c) => !c.archived)
  const made = await api(base, '/api/perks', jsonPost({ record: { kind: 'perk', title: `${RUN_TAG} perk`, categoryId: cat.id, value: 'Test value', locations: [`${RUN_TAG} place`], redeem: ['Test step one', 'Test step two'], limit: { count: 2, period: 'season' } } }))
  ok('owner adds a perk', made.status === 200)
  const perk = made.body.record
  ok('Verified without an official source is refused', (await api(base, '/api/perks', jsonPost({ record: { ...perk, status: 'verified' }, baseUpdatedAt: perk.updatedAt }))).status === 400)
  if (READ_KEY) {
    const r = await api(base, '/api/perks', { headers: { 'x-ops-key': READ_KEY } })
    if (r.status === 200) {
      ok('a reader gets no personal layer', r.body.personal === undefined && r.body.owner === false)
      ok('a reader cannot write', (await api(base, '/api/perks', jsonPost({ personal: { perkId: perk.id, favorite: true } }, READ_KEY))).status === 401)
    }
  }

  const { ctx, page, errors } = await newPage(browser, 'iPhone SE', base, { bypassCSP: true })
  try {
    await unlockByStorage(page, base)
    await page.goto(`${base}/perks?q=${encodeURIComponent(RUN_TAG)}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('.perk-row')
    ok('search finds the perk', (await page.locator('.perk-row', { hasText: `${RUN_TAG} perk` }).count()) === 1)
    ok('perks list: no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    await a11yCheck(page, 'Perks list')
    await page.locator('.perk-row__main', { hasText: `${RUN_TAG} perk` }).click()
    await page.waitForSelector('.perk-key')
    ok('detail answers what / where / how first', (await page.locator('.perk-key__q h2').allInnerTexts()).map((t) => t.trim().toLowerCase()).join('|') === 'what you get|where you can use it|how to redeem')
    ok('an unconfirmed perk says Not verified', await page.locator('.trust', { hasText: 'Not verified' }).isVisible())
    await page.locator('.perk__title .perk-fav').click()
    await page.locator('button', { hasText: 'Log use' }).click()
    await page.waitForFunction(() => document.querySelector('.perk-usage__big')?.textContent === '1')
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForSelector('.perk-key')
    ok('favorite and usage persist', (await page.locator('.perk__title .perk-fav').getAttribute('aria-pressed')) === 'true' && (await page.locator('.perk-usage__big').innerText()) === '1')
    ok('perk page: no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
    const tiny = await page.evaluate(() => [...document.querySelectorAll('.perk-fav, .perk-places a, .perk-log .btn, .perk-ownerblock .btn')].filter((el) => el.getBoundingClientRect().height < 36).length)
    ok('perk page: touch targets are large enough', tiny === 0, `${tiny} small`)
    await a11yCheck(page, 'Perk page')
    ok('no console errors', errors.length === 0, errors.join(' | '))
  } finally {
    await ctx.close()
    const cur = (await api(base, '/api/perks', { headers: { 'x-ops-key': KEY } })).body?.perks?.find((p) => p.id === perk?.id)
    if (cur) {
      await api(base, '/api/perks', jsonPost({ personal: { perkId: cur.id, favorite: false, uses: [] } }))
      await api(base, '/api/perks', jsonPost({ record: { ...cur, archived: true }, baseUpdatedAt: cur.updatedAt, note: 'E2E cleanup' }))
    }
  }
}

async function main() {
  const browser = await chromium.launch()
  let srv = null
  try {
    const base = REMOTE || (srv = await startServer(5198, {})).base
    console.log(`Epic Mountain Ops E2E → ${base}`)
    await initShare(base)
    if (REMOTE) await initReadSession(base)
    await apiSuite(base)
    await layoutSuite(browser, base)
    await explorerSuite(browser, base)
    await guideSuite(browser, base)
    await learningSuite(browser, base)
    await juniorTradeSuite(browser, base)
    await editingSuite(browser, base)
    await captureSuite(browser, base)
    await reviewSuite(browser, base)
    await desktopSuite(browser, base)
    await a11ySuite(browser, base)
    await toolkitSuite(browser, base)
    await screeningSuite(browser, base)
    await programsSuite(browser, base)
    await perksSuite(browser, base)
    if (!REMOTE) await privateSuite(browser)
    if (!REMOTE) await passkeySuite(browser)
    else console.log('\nPrivate mode: skipped against a deployment (needs a server started with OPS_PRIVATE=1) — run locally.')
  } catch (err) {
    results.push({ suite: current, name: 'suite crashed', pass: false, extra: String(err?.message || err).split('\n')[0] })
    console.error(err)
  } finally {
    await browser.close()
    srv?.stop()
  }
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length) {
    for (const f of failed) console.log(`  ✗ [${f.suite}] ${f.name} ${f.extra}`)
    process.exit(1)
  }
  process.exit(0)
}

main()
