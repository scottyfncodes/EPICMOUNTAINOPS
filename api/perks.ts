import {
  handler,
  HttpError,
  isEditor,
  listPerkPersonal,
  listPerks,
  perkHistory,
  query,
  readJson,
  requireEditor,
  requirePerksReader,
  savePerkPersonal,
  savePerkRecord,
  send,
} from '../server/core.js'

/**
 * Employee perks. Reading needs a credential whether or not the atlas is
 * private (employee-only information is never public). Writes, history and
 * the personal layer — favorites, private notes, usage — are the owner's
 * alone and are never sent to a reader.
 */
export default handler({
  GET: async (req, res) => {
    await requirePerksReader(req)
    const owner = await isEditor(req)
    const history = query(req, 'history')
    if (history) {
      if (!owner) throw new HttpError(401, 'History is available to the owner only.')
      return send(res, 200, { history: await perkHistory(history) })
    }
    const [data, personal] = await Promise.all([listPerks({ includeArchived: owner }), owner ? listPerkPersonal() : Promise.resolve(undefined)])
    send(res, 200, { ...data, ...(owner ? { personal } : {}), owner, serverTime: new Date().toISOString() })
  },
  POST: async (req, res) => {
    await requireEditor(req)
    const body = await readJson<{ record?: unknown; personal?: unknown; baseUpdatedAt?: string; note?: string }>(req)
    if (body.personal !== undefined) return send(res, 200, { personal: await savePerkPersonal(body.personal) })
    send(res, 200, { record: await savePerkRecord(body.record, { baseUpdatedAt: body.baseUpdatedAt, note: body.note }) })
  },
})
