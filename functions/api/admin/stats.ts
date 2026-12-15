import { ensureSchema, json } from '../../_lib/db'

interface Env { DB: D1Database; ADMIN_PASSWORD?: string }

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  const url = new URL(request.url)
  const pw = url.searchParams.get('password') || ''
  if (pw !== (env.ADMIN_PASSWORD || 'RK-Admin-2026!')) return json({ error: 'Unauthorized' }, 401)

  const users = await env.DB.prepare('SELECT tier, COUNT(*) as c FROM users GROUP BY tier').all()
  const contents = await env.DB.prepare('SELECT COUNT(*) as c FROM contents').first()
  const media = await env.DB.prepare('SELECT COUNT(*) as c FROM media_assets').first()
  const pending = await env.DB.prepare("SELECT COUNT(*) as c FROM orders WHERE status='PENDING'").first()
  const totalUsers = await env.DB.prepare('SELECT COUNT(*) as c FROM users').first()

  const byTier: Record<string, number> = { FREE: 0, PRO: 0 }
  for (const r of (users.results || []) as any[]) byTier[r.tier] = r.c

  return json({
    totalUsers: (totalUsers as any)?.c || 0,
    free: byTier.FREE || 0,
    pro: byTier.PRO || 0,
    totalContents: (contents as any)?.c || 0,
    totalMedia: (media as any)?.c || 0,
    pendingOrders: (pending as any)?.c || 0,
  })
}