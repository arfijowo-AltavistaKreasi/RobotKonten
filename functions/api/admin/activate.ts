import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database; ADMIN_PASSWORD?: string }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { password, order_id } = body || {}
  if (password !== (env.ADMIN_PASSWORD || 'RK-Admin-2026!')) return json({ error: 'Unauthorized' }, 401)
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ? OR id_order = ?').bind(order_id, order_id).first() as any
  if (!order) return json({ error: 'Order tidak ditemukan' }, 404)
  await env.DB.prepare("UPDATE orders SET status='PAID' WHERE id = ?").bind(order.id).run()
  if (order.user_id) {
    await env.DB.prepare("UPDATE users SET tier='PRO', kuota_terpakai=0, kuota_reset_at=datetime('now') WHERE id=?").bind(order.user_id).run()
  } else if (order.email) {
    await env.DB.prepare("UPDATE users SET tier='PRO', kuota_terpakai=0 WHERE email=?").bind(order.email).run()
  }
  return json({ ok: true })
}