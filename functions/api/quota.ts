import { ensureSchema, json } from '../_lib/db'

interface Env {
  DB: D1Database
  AI: any
}

function today(): string { return new Date().toISOString().slice(0, 10) }

async function getTier(db: D1Database, userId: any): Promise<string> {
  if (!userId) return 'FREE'
  const row: any = await db.prepare('SELECT tier FROM users WHERE id = ?').bind(userId).first()
  return row?.tier || 'FREE'
}

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  const url = new URL(request.url)
  const userId = url.searchParams.get('user_id')
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'anon'
  const identifier = userId ? `u:${userId}` : `ip:${ip}`
  const tier = await getTier(env.DB, userId)
  const limit = tier === 'PRO' ? 100 : 3
  const date = today()
  const row: any = await env.DB.prepare('SELECT count FROM usage WHERE identifier = ? AND date = ?').bind(identifier, date).first()
  const used = row?.count || 0
  return json({ tier, used, limit, remaining: Math.max(0, limit - used) })
}