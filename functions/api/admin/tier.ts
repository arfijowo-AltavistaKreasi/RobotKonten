import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database; ADMIN_PASSWORD?: string }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { password, user_id, tier } = body || {}
  if (password !== (env.ADMIN_PASSWORD || 'RK-Admin-2026!')) return json({ error: 'Unauthorized' }, 401)
  if (!user_id || !tier) return json({ error: 'Data tidak lengkap' }, 400)
  await env.DB.prepare('UPDATE users SET tier=?, kuota_terpakai=? WHERE id=?').bind(tier, 0, user_id).run()
  return json({ ok: true })
}