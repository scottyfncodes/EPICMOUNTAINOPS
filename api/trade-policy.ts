import { getPolicy, handler, readJson, requireEditor, requireReader, resetPolicy, savePolicy, send } from '../server/core.js'

/** The trade-in policy the quote builder calculates with. Readable like the atlas; only the owner changes it. */
export default handler({
  GET: async (req, res) => {
    await requireReader(req)
    send(res, 200, { policy: await getPolicy() })
  },
  POST: async (req, res) => {
    await requireEditor(req)
    const body = await readJson<{ policy?: unknown; reset?: boolean }>(req)
    send(res, 200, { policy: body.reset ? await resetPolicy() : await savePolicy(body.policy) })
  },
})
