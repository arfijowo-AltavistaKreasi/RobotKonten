import { ensureSchema, json, hashPassword, genSalt } from '../../_lib/db'

interface Env { DB: D1Database }

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }

  const { nama, nama_bisnis, email, password } = body || {}
  if (!email || !password) return json({ error: 'Email & password wajib' }, 400)

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first()
  if (existing) return json({ error: 'Email sudah terdaftar' }, 409)

  const salt = genSalt()
  const password_hash = await hashPassword(password, salt)
  const res = await env.DB.prepare(
    'INSERT INTO users (nama, nama_bisnis, email, password_hash, salt, tier) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(nama || '', nama_bisnis || '', email, password_hash, salt, 'FREE').run()

  const user = { id: res.meta.last_row_id, nama, nama_bisnis, email, tier: 'FREE' }
  return json({ user })
}