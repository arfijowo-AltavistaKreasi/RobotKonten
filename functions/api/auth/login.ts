import { ensureSchema, json, hashPassword } from '../../_lib/db'

interface Env { DB: D1Database }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }

  const { email, password } = body || {}
  if (!email || !password) return json({ error: 'Email & password wajib' }, 400)

  const row: any = await env.DB.prepare(
    'SELECT id, nama, nama_bisnis, email, tier, password_hash, salt FROM users WHERE email = ?'
  ).bind(email).first()

  if (!row) return json({ error: 'Akun tidak ditemukan' }, 404)

  const hash = await hashPassword(password, row.salt)
  if (hash !== row.password_hash) return json({ error: 'Password salah' }, 401)

  const user = { id: row.id, nama: row.nama, nama_bisnis: row.nama_bisnis, email: row.email, tier: row.tier }
  return json({ user })
}