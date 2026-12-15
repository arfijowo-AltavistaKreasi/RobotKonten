import { ensureSchema, json } from '../_lib/db'

interface Env { DB: D1Database }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { user_id, nama, email, paket, nominal } = body || {}
  if (!nama || !email || !paket) return json({ error: 'Data tidak lengkap' }, 400)
  const now = new Date()
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  const rand = Math.floor(1000 + Math.random() * 9000)
  const id_order = `RK-${dateStr}-${rand}`
  await env.DB.prepare(
    'INSERT INTO orders (id_order, user_id, nama, email, paket, nominal, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(id_order, user_id || null, nama, email, paket, nominal || '', 'PENDING').run()
  return json({ ok: true, id_order })
}