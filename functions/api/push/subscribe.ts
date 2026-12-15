import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { user_id, endpoint, keys, jam_pengingat } = body || {}
  if (!endpoint || !keys?.p256dh || !keys?.auth) return json({ error: 'subscription invalid' }, 400)
  await env.DB.prepare(
    'INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, jam_pengingat, aktif) VALUES (?, ?, ?, ?, ?, 1)'
  ).bind(user_id || null, endpoint, keys.p256dh, keys.auth, jam_pengingat || '17:00').run()
  return json({ ok: true })
}