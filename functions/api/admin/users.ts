import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database; ADMIN_PASSWORD?: string }

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  const url = new URL(request.url)
  const pw = url.searchParams.get('password') || ''
  if (pw !== (env.ADMIN_PASSWORD || 'RK-Admin-2026!')) return json({ error: 'Unauthorized' }, 401)
  const q = url.searchParams.get('q') || ''
  let sql = 'SELECT u.id, u.nama, u.nama_bisnis, u.email, u.tier, u.kuota_terpakai, u.created_at, b.nama_brand FROM users u LEFT JOIN brand_dna b ON b.user_id = u.id ORDER BY u.created_at DESC'
  const stmt = env.DB.prepare(sql)
  const rows = await stmt.all()
  let results = rows.results || []
  if (q) {
    const low = q.toLowerCase()
    results = results.filter((r: any) =>
      (r.nama || '').toLowerCase().includes(low) ||
      (r.email || '').toLowerCase().includes(low) ||
      (r.nama_brand || '').toLowerCase().includes(low)
    )
  }
  return json({ users: results })
}