import { handler, hasReadSession, isPrivate, readCookieHeader, readJson, roleForKey, send } from '../server/core.js'

export default handler({
  /** Session state, so a private atlas can show its lock screen without leaking content. */
  GET: async (req, res) => {
    send(res, 200, { private: isPrivate(), session: hasReadSession(req), editingConfigured: Boolean(process.env.OPS_EDIT_KEY) })
  },
  /** Check a key. The response says which role it grants; only the edit key allows changes. */
  POST: async (req, res) => {
    const body = await readJson<{ key?: string; remember?: boolean }>(req)
    // Small fixed delay blunts rapid guessing.
    await new Promise((r) => setTimeout(r, 400))
    if (!process.env.OPS_EDIT_KEY) return send(res, 503, { ok: false, error: 'Editing is not configured on this server.' })
    const role = roleForKey(typeof body.key === 'string' ? body.key : undefined)
    if (!role) return send(res, 401, { ok: false })
    // A successful unlock also opens a read session (HttpOnly cookie) so images load in private mode.
    send(res, 200, { ok: true, role }, { 'Set-Cookie': readCookieHeader(false, role, body.remember !== false) })
  },
  /** Lock this device: clears the read session and the browser's HTTP cache for this site. */
  DELETE: async (_req, res) => {
    send(res, 200, { ok: true }, { 'Set-Cookie': readCookieHeader(true), 'Clear-Site-Data': '"cache"' })
  },
})
