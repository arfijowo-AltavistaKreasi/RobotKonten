import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database }

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  const url = new URL(request.url)
  const userId = url.searchParams.get('user_id')
  if (!userId) return json({ error: 'user_id wajib' }, 400)

  const row = await env.DB.prepare(
    'SELECT * FROM brand_dna WHERE user_id = ? ORDER BY id DESC LIMIT 1'
  ).bind(userId).first()
  return json({ brand: row || null })
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }

  const { user_id, nama_brand, bidang_usaha, target_audiens, gaya_bahasa, brief_style, warna_utama, logo_base64 } = body || {}
  if (!user_id) return json({ error: 'user_id wajib' }, 400)

  let logo_media_id: number | null = null
  if (logo_base64) {
    const r = await env.DB.prepare(
      'INSERT INTO media_assets (user_id, mime_type, data_base64) VALUES (?, ?, ?)'
    ).bind(user_id, 'image/png', logo_base64).run()
    logo_media_id = r.meta.last_row_id as number
  }

  const res = await env.DB.prepare(
    'INSERT INTO brand_dna (user_id, nama_brand, bidang_usaha, target_audiens, gaya_bahasa, brief_style, warna_utama, logo_media_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(user_id, nama_brand || '', bidang_usaha || '', target_audiens || '', gaya_bahasa || '', brief_style || '', warna_utama || '#800020', logo_media_id).run()

  return json({ ok: true, brand_id: res.meta.last_row_id, logo_media_id })
}