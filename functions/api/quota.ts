import { ensureSchema, json } from '../_lib/db'
import { FREE_DAILY_LIMIT, FREE_UNLIMITED_UNTIL, isFreeUnlimited } from '../../shared/quota'

function today(): string { return new Date().toISOString().slice(0, 10) }

async function getTier(db: any, userId: any): Promise<string> {
  if (!userId) return 'FREE'
  const row: any = await db.prepare('SELECT tier FROM users WHERE id = ?').bind(userId).first()
  return row?.tier || 'FREE'
}

export const onRequestGet: any = async (ctx: any) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  const url = new URL(request.url)
  const userId = url.searchParams.get('user_id')
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'anon'
  const identifier = userId ? `u:${userId}` : `ip:${ip}`
  const tier = await getTier(env.DB, userId)
  const isPro = tier === 'PRO'
  const unlimited = !isPro && isFreeUnlimited()
  const limit = isPro ? 250 : FREE_DAILY_LIMIT
  const date = isPro ? new Date().toISOString().slice(0, 7) : today()
  const row: any = await env.DB.prepare('SELECT count FROM usage WHERE identifier = ? AND date = ?').bind(identifier, date).first()
  const used = row?.count || 0
  const remaining = unlimited ? limit : Math.max(0, limit - used)
  return json({
    tier,
    used,
    limit,
    remaining,
    unlimited,
    promoUntil: unlimited ? FREE_UNLIMITED_UNTIL : null,
  })
}