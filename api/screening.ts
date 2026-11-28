import {
  deleteScreeningRecord,
  getScreeningSettings,
  handler,
  HttpError,
  importBindingList,
  listScreening,
  query,
  readJson,
  readScreeningPhoto,
  requireCatalogReader,
  requireEditor,
  saveScreeningPhoto,
  saveScreeningRecord,
  saveScreeningSettings,
  screeningHistory,
  send,
} from '../server/core.js'

/**
 * JR Trades equipment screening: binding indemnification records, boot
 * condition references and their photos. Owner only, for reading as well as
 * writing — it holds non-public manufacturer and shop documentation.
 */
export default handler({
  GET: async (req, res) => {
    await requireCatalogReader(req)
    const photo = query(req, 'photo')
    if (photo) {
      const img = await readScreeningPhoto(photo)
      if (!img) throw new HttpError(404, 'Photo not found')
      res.statusCode = 200
      res.setHeader('Content-Type', img.mime)
      res.setHeader('Content-Length', String(img.data.length))
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
      // Content-addressed, so it never changes; only this browser may keep it, briefly.
      res.setHeader('Cache-Control', 'private, max-age=86400')
      res.setHeader('Vary', 'Cookie, x-ops-key')
      return void res.end(img.data)
    }
    const history = query(req, 'history')
    if (history) return send(res, 200, { history: await screeningHistory(history) })
    const [data, settings] = await Promise.all([listScreening(), getScreeningSettings()])
    send(res, 200, { ...data, settings, serverTime: new Date().toISOString() })
  },
  POST: async (req, res) => {
    await requireEditor(req)
    const body = await readJson<{ record?: unknown; baseUpdatedAt?: string; note?: string; import?: unknown; photo?: any; settings?: unknown }>(req)
    if (body.import !== undefined) return send(res, 200, await importBindingList(body.import))
    if (body.photo !== undefined) return send(res, 200, { photo: await saveScreeningPhoto(body.photo || {}) })
    if (body.settings !== undefined) return send(res, 200, { settings: await saveScreeningSettings(body.settings) })
    send(res, 200, { record: await saveScreeningRecord(body.record, { baseUpdatedAt: body.baseUpdatedAt, note: body.note }) })
  },
  DELETE: async (req, res) => {
    await requireEditor(req)
    const id = query(req, 'id')
    if (!id) throw new HttpError(400, 'Missing id')
    await deleteScreeningRecord(id)
    send(res, 200, { ok: true })
  },
})
