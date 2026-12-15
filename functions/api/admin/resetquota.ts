import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database; ADMIN_PASSWORD?: string }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { password, user_id } = body || {}
  if (password !== (env.ADMIN_PASSWORD || 'RK-Admin-2026!')) return json({ error: 'Unauthorized' }, 401)
  await env.DB.prepare('UPDATE users SET kuota_terpakai=0 WHERE id=?').bind(user_id).run()
  return json({ ok: true })
}