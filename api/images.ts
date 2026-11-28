import { handler, isPrivate, HttpError, query, readImage, readJson, requireEditor, requireReader, saveImage, send, updateImageCaption } from '../server/core.js'

export default handler({
  GET: async (req, res) => {
    await requireReader(req)
    const id = query(req, 'id')
    if (!id) throw new HttpError(400, 'Missing id')
    const img = await readImage(id)
    if (!img) throw new HttpError(404, 'Image not found')
    res.statusCode = 200
    res.setHeader('Content-Type', img.mime)
    res.setHeader('Content-Length', String(img.data.length))
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
    // Image ids are content hashes, so they never change. A private atlas lets only
    // this browser keep a copy (never a CDN or shared cache), for a day at most;
    // locking the device clears it.
    if (isPrivate()) {
      res.setHeader('Cache-Control', 'private, max-age=86400')
      res.setHeader('Vary', 'Cookie')
    } else res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    res.end(img.data)
  },
  POST: async (req, res) => {
    await requireEditor(req)
    const body = await readJson(req)
    send(res, 200, { image: await saveImage(body) })
  },
  PATCH: async (req, res) => {
    await requireEditor(req)
    const body = await readJson<{ id?: string; caption?: string }>(req)
    if (!body.id) throw new HttpError(400, 'Missing id')
    await updateImageCaption(body.id, body.caption ?? '')
    send(res, 200, { ok: true })
  },
})
