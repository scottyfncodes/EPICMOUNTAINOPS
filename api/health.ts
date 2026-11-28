import { ensureReady, handler, isPrivate, send } from '../server/core.js'

export default handler({
  GET: async (_req, res) => {
    await ensureReady()
    send(res, 200, { ok: true, editingConfigured: Boolean(process.env.OPS_EDIT_KEY), private: isPrivate() })
  },
})
