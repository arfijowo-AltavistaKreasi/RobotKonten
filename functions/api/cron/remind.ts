import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database }

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { env } = ctx
  await ensureSchema(env.DB)
  const now = new Date()
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const rows = await env.DB.prepare(
    'SELECT * FROM push_subscriptions WHERE aktif = 1 AND jam_pengingat = ?'
  ).bind(hm).all()
  // In a full implementation, send web-push to each subscription here.
  return json({ ok: true, time: hm, due: (rows.results || []).length })
}