import { ensureSchema } from '../../_lib/db'

interface Env { DB: D1Database }

function b64decode(str: string): Uint8Array {
  const bin = atob(str)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { env, params } = ctx
  await ensureSchema(env.DB)
  const id = params.id
  const row: any = await env.DB.prepare(
    'SELECT mime_type, data_base64 FROM media_assets WHERE id = ?'
  ).bind(id).first()

  if (!row) return new Response('Not found', { status: 404 })

  const bytes = b64decode(row.data_base64)
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': row.mime_type || 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  })
}