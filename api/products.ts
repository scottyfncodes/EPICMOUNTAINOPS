import { deleteProduct, handler, HttpError, importProducts, listProducts, query, readJson, requireCatalogReader, requireEditor, saveProduct, send } from '../server/core.js'

/**
 * JR Trades Toolkit product catalog. Owner only, for reading as well as
 * writing: it holds non-public prices. Never cached by a browser or CDN.
 */
export default handler({
  GET: async (req, res) => {
    await requireCatalogReader(req)
    send(res, 200, { products: await listProducts(), serverTime: new Date().toISOString() })
  },
  POST: async (req, res) => {
    await requireEditor(req)
    const body = await readJson<{ product?: unknown; import?: unknown }>(req)
    if (body.import !== undefined) return send(res, 200, await importProducts(body.import))
    send(res, 200, { product: await saveProduct(body.product) })
  },
  DELETE: async (req, res) => {
    await requireEditor(req)
    const id = query(req, 'id')
    if (!id) throw new HttpError(400, 'Missing id')
    await deleteProduct(id)
    send(res, 200, { ok: true })
  },
})
