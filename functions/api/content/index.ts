import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { user_id, topik, image_media_id, caption, hashtags, alt_text, status, tanggal_jadwal } = body || {}
  const res = await env.DB.prepare(
    'INSERT INTO contents (user_id, tanggal_jadwal, topik, image_media_id, caption, hashtags, alt_text, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(user_id || null, tanggal_jadwal || null, topik || '', image_media_id || null, caption || '', hashtags || '', alt_text || '', status || 'draft').run()
  return json({ ok: true, content_id: res.meta.last_row_id })
}

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  const url = new URL(request.url)
  const userId = url.searchParams.get('user_id')
  if (!userId) return json({ contents: [] })
  const res = await env.DB.prepare('SELECT * FROM contents WHERE user_id = ? ORDER BY id DESC LIMIT 50').bind(userId).all()
  return json({ contents: res.results || [] })
}