import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { user_id, mime_type, data_base64 } = body || {}
  if (!data_base64) return json({ error: 'data_base64 wajib' }, 400)
  const clean = String(data_base64).replace(/^data:[^,]+,/, '')
  const res = await env.DB.prepare(
    'INSERT INTO media_assets (user_id, mime_type, data_base64) VALUES (?, ?, ?)'
  ).bind(user_id || null, mime_type || 'image/png', clean).run()
  return json({ ok: true, media_id: res.meta.last_row_id })
}