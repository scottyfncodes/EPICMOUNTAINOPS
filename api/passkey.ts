import {
  fromThisApp,
  handler,
  HttpError,
  keyMatches,
  listPasskeys,
  ownerCookieHeader,
  ownerSession,
  query,
  readJson,
  requireEditor,
  savePasskeys,
  send,
  type Req,
} from '../server/core.js'
import {
  authenticationOptions,
  CHALLENGE_COOKIE,
  challengeCookie,
  clearChallengeCookie,
  completeAuthentication,
  completeRegistration,
  consumeEnrollToken,
  createEnrollToken,
  enrollTokenValid,
  expectedChallenge,
  registrationOptions,
} from '../server/passkeys.js'

const cookieValue = (req: Req, name: string) =>
  (req.headers.cookie || '')
    .split(';')
    .map((p) => p.trim().split('='))
    .find(([k]) => k === name)?.[1]

/** Who may add a passkey: the signed-in owner, a key holder (fallback), or a valid one-time setup link. */
async function mayRegister(req: Req, token: unknown): Promise<'owner' | 'key' | 'link'> {
  if (fromThisApp(req) && (await ownerSession(req))) return 'owner'
  const h = req.headers['x-ops-key']
  if (keyMatches(Array.isArray(h) ? h[0] : h)) return 'key'
  if (await enrollTokenValid(token)) return 'link'
  throw new HttpError(401, 'This setup link has expired or was already used.')
}

export default handler({
  /** The owner's passkeys (names and dates only). */
  GET: async (req, res) => {
    await requireEditor(req)
    const current = await ownerSession(req)
    const list = await listPasskeys()
    send(res, 200, {
      passkeys: list.map((k) => ({ id: k.id, name: k.name, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt, current: k.id === current?.cid })),
    })
  },

  POST: async (req, res) => {
    if (req.headers['x-ops-client'] !== '1') throw new HttpError(400, 'Unsupported client.')
    const body = await readJson<{ action?: string; token?: string; response?: any; name?: string }>(req)
    switch (body.action) {
      case 'register-options': {
        await mayRegister(req, body.token)
        const options = await registrationOptions(req)
        return send(res, 200, { options }, { 'Set-Cookie': await challengeCookie(options.challenge, 'register') })
      }
      case 'register': {
        const via = await mayRegister(req, body.token)
        const challenge = await expectedChallenge(cookieValue(req, CHALLENGE_COOKIE), 'register')
        const key = await completeRegistration(req, body.response, challenge, String(body.name || ''))
        if (via === 'link') await consumeEnrollToken()
        return send(res, 200, { ok: true }, { 'Set-Cookie': [clearChallengeCookie(), await ownerCookieHeader(key.id)] })
      }
      case 'login-options': {
        if (!(await listPasskeys(true)).length) throw new HttpError(409, 'Sign-in isn’t set up yet. Open your setup link on this device.')
        const options = await authenticationOptions(req)
        return send(res, 200, { options }, { 'Set-Cookie': await challengeCookie(options.challenge, 'login') })
      }
      case 'login': {
        const challenge = await expectedChallenge(cookieValue(req, CHALLENGE_COOKIE), 'login')
        const key = await completeAuthentication(req, body.response, challenge)
        return send(res, 200, { ok: true }, { 'Set-Cookie': [clearChallengeCookie(), await ownerCookieHeader(key.id)] })
      }
      case 'setup-link': {
        // A signed-in owner (or key holder) can mint a fresh one-time link, e.g. for a device that can't use a synced passkey.
        await requireEditor(req)
        return send(res, 200, await createEnrollToken())
      }
    }
    throw new HttpError(400, 'Unknown action.')
  },

  /** Remove a passkey. Removing the one in use signs this device out. */
  DELETE: async (req, res) => {
    await requireEditor(req)
    const id = query(req, 'id')
    if (!id) throw new HttpError(400, 'Missing id')
    const list = await listPasskeys(true)
    if (!list.some((k) => k.id === id)) throw new HttpError(404, 'Passkey not found.')
    await savePasskeys(list.filter((k) => k.id !== id))
    send(res, 200, { ok: true })
  },
})
