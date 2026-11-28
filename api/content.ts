import { handler, isEditor, isPrivate, listEntities, listImages, ownerCookieHeader, ownerSession, requireReader, send } from '../server/core.js'

export default handler({
  GET: async (req, res) => {
    await requireReader(req)
    const [entities, images, owner] = await Promise.all([listEntities(), listImages(), ownerSession(req)])
    send(
      res,
      200,
      {
        entities,
        images,
        serverTime: new Date().toISOString(),
        editable: await isEditor(req),
        private: isPrivate(),
        owner: Boolean(owner),
      },
      // Each visit renews the owner's sign-in, so it only lapses after 400 days unused.
      owner ? { 'Set-Cookie': await ownerCookieHeader(owner.cid) } : {},
    )
  },
})
