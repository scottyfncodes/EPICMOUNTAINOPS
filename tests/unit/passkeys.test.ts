/**
 * Passkey setup links and ceremony plumbing. The cryptographic WebAuthn
 * ceremony itself is exercised end-to-end with a virtual authenticator.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import passkeyApi from '../../api/passkey'
import { ensureReady, resetAuthCaches, savePasskeys, type Req, type Res } from '../../server/core'
import { createDevSql } from '../../server/dev-sql'
import { challengeCookie, consumeEnrollToken, createEnrollToken, enrollTokenValid, expectedChallenge, relyingParty } from '../../server/passkeys'

beforeAll(async () => {
  ;(globalThis as any).__opsDevSql = await createDevSql('memory://')
  resetAuthCaches()
  await ensureReady()
  process.env.OPS_EDIT_KEY = 'edit-key-for-passkey-tests-01'
})

const req = (body: unknown, headers: Record<string, string> = {}): Req =>
  ({ method: 'POST', url: '/api/passkey', headers: { host: 'emo.test', 'x-ops-client': '1', ...headers }, body }) as unknown as Req
function res() {
  const headers: Record<string, string | string[]> = {}
  let body = ''
  const r = { statusCode: 200, setHeader: (k: string, v: any) => (headers[k.toLowerCase()] = v), end: (b?: string) => (body = b || '') }
  return { r: r as unknown as Res, get status() { return r.statusCode }, headers, json: () => JSON.parse(body || 'null') }
}

describe('one-time setup links', () => {
  it('are random, stored only as a hash, and single-use', async () => {
    const { token, expiresAt } = await createEnrollToken()
    expect(token.length).toBeGreaterThanOrEqual(32)
    expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(47 * 3600_000)
    expect(await enrollTokenValid(token)).toBe(true)
    expect(await enrollTokenValid(token + 'x')).toBe(false)
    expect(await enrollTokenValid('')).toBe(false)
    await consumeEnrollToken()
    expect(await enrollTokenValid(token)).toBe(false)
  })

  it('a new link replaces the previous one', async () => {
    const a = await createEnrollToken()
    const b = await createEnrollToken()
    expect(await enrollTokenValid(a.token)).toBe(false)
    expect(await enrollTokenValid(b.token)).toBe(true)
  })
})

describe('challenges', () => {
  it('are signed, single-purpose and checked', async () => {
    const c = (await challengeCookie('abc', 'login')).split(';')[0].split('=')[1]
    expect(await expectedChallenge(c, 'login')).toBe('abc')
    await expect(expectedChallenge(c, 'register')).rejects.toThrow(/expired/)
    await expect(expectedChallenge(c.replace(/.$/, (x) => (x === 'A' ? 'B' : 'A')), 'login')).rejects.toThrow(/expired/)
    await expect(expectedChallenge(undefined, 'login')).rejects.toThrow(/expired/)
  })
})

describe('the passkey endpoint', () => {
  it('binds passkeys to this site only', () => {
    expect(relyingParty(req({}, { host: 'epic-mountain-ops.vercel.app', 'x-forwarded-proto': 'https' }))).toEqual({ rpID: 'epic-mountain-ops.vercel.app', origin: 'https://epic-mountain-ops.vercel.app' })
    expect(relyingParty(req({}, { host: 'localhost:5173' }))).toEqual({ rpID: 'localhost', origin: 'http://localhost:5173' })
  })

  it('refuses to start setup without the owner, a key or a valid link', async () => {
    for (const body of [{ action: 'register-options' }, { action: 'register-options', token: 'not-a-real-token-123456' }]) {
      const out = res()
      await passkeyApi(req(body), out.r)
      expect(out.status).toBe(401)
    }
  })

  it('starts setup from a valid link and asks for a discoverable, user-verified passkey', async () => {
    const { token } = await createEnrollToken()
    const out = res()
    await passkeyApi(req({ action: 'register-options', token }), out.r)
    expect(out.status).toBe(200)
    const { options } = out.json()
    expect(options.rp.id).toBe('emo.test')
    expect(options.authenticatorSelection).toMatchObject({ residentKey: 'required', userVerification: 'required' })
    expect(String(out.headers['set-cookie'])).toMatch(/^ops_chal=.*HttpOnly; SameSite=Strict/)
  })

  it('a key holder can start setup too (fallback)', async () => {
    const out = res()
    await passkeyApi(req({ action: 'register-options' }, { 'x-ops-key': 'edit-key-for-passkey-tests-01' }), out.r)
    expect(out.status).toBe(200)
  })

  it('sign-in explains when no passkey exists yet', async () => {
    await savePasskeys([])
    const out = res()
    await passkeyApi(req({ action: 'login-options' }), out.r)
    expect(out.status).toBe(409)
    expect(out.json().error).toMatch(/setup link/)
  })

  it('requires the app’s own header (no cross-site posts)', async () => {
    const out = res()
    await passkeyApi({ ...req({ action: 'login-options' }), headers: { host: 'emo.test' } } as Req, out.r)
    expect(out.status).toBe(400)
  })

  it('only the owner can mint a new link or list and remove passkeys', async () => {
    for (const [method, body] of [
      ['POST', { action: 'setup-link' }],
      ['GET', undefined],
      ['DELETE', undefined],
    ] as const) {
      const out = res()
      await passkeyApi({ ...req(body), method, url: '/api/passkey?id=x' } as Req, out.r)
      expect(out.status, method).toBe(401)
    }
  })
})
