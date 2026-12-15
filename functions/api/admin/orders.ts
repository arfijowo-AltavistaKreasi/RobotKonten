import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database; ADMIN_PASSWORD?: string }

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  const url = new URL(request.url)
  const pw = url.searchParams.get('password') || ''
  if (pw !== (env.ADMIN_PASSWORD || 'RK-Admin-2026!')) return json({ error: 'Unauthorized' }, 401)
  const status = url.searchParams.get('status') || 'Semua'
  let q = 'SELECT * FROM orders ORDER BY created_at DESC'
  if (status !== 'Semua') q = "SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC"
  const stmt = status !== 'Semua' ? env.DB.prepare(q).bind(status) : env.DB.prepare(q)
  const rows = await stmt.all()
  return json({ orders: rows.results || [] })
}