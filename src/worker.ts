import { onRequestPost as authRegister } from '../functions/api/auth/register'
import { onRequestPost as authLogin } from '../functions/api/auth/login'
import * as brand from '../functions/api/brand/index'
import { onRequestPost as generate } from '../functions/api/generate'
import { onRequestGet as quota } from '../functions/api/quota'
import * as mediaIndex from '../functions/api/media/index'
import * as mediaId from '../functions/api/media/[id]'
import * as contentIndex from '../functions/api/content/index'
import { onRequestPost as topics } from '../functions/api/topics'
import { onRequestPost as orders } from '../functions/api/orders'
import { onRequestPost as pushSubscribe } from '../functions/api/push/subscribe'
import { onRequestGet as pushVapid } from '../functions/api/push/vapid'
import { onRequestGet as cronRemind } from '../functions/api/cron/remind'
import * as adminStats from '../functions/api/admin/stats'
import * as adminOrders from '../functions/api/admin/orders'
import * as adminActivate from '../functions/api/admin/activate'
import * as adminUsers from '../functions/api/admin/users'
import * as adminTier from '../functions/api/admin/tier'
import * as adminReset from '../functions/api/admin/resetquota'
import { sendWebPush } from '../functions/_lib/webpush'
import { ensureSchema } from '../functions/_lib/db'

function pick(handler: any, method: string): any {
  if (method === 'GET') return handler.onRequestGet || handler.onRequest
  if (method === 'POST') return handler.onRequestPost || handler.onRequest
  if (method === 'PUT') return handler.onRequestPut || handler.onRequest
  if (method === 'DELETE') return handler.onRequestDelete || handler.onRequest
  return handler.onRequest
}

async function dispatch(request: Request, env: any, ctx: any): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method

  // media by id
  const mediaMatch = path.match(/^\/api\/media\/([^/]+)$/)
  if (mediaMatch) {
    const params = { id: mediaMatch[1] }
    const fn = pick(mediaId, method)
    if (!fn) return new Response('Method not allowed', { status: 405 })
    return fn({ request, env, ctx, params })
  }

  const routes: Array<{ re: RegExp; handler: any }> = [
    { re: /^\/api\/auth\/register$/, handler: { onRequestPost: authRegister } },
    { re: /^\/api\/auth\/login$/, handler: { onRequestPost: authLogin } },
    { re: /^\/api\/brand$/, handler: brand },
    { re: /^\/api\/generate$/, handler: { onRequestPost: generate } },
    { re: /^\/api\/quota$/, handler: { onRequestGet: quota } },
    { re: /^\/api\/media$/, handler: mediaIndex },
    { re: /^\/api\/content$/, handler: contentIndex },
    { re: /^\/api\/topics$/, handler: { onRequestPost: topics } },
    { re: /^\/api\/orders$/, handler: { onRequestPost: orders } },
    { re: /^\/api\/push\/subscribe$/, handler: { onRequestPost: pushSubscribe } },
    { re: /^\/api\/push\/vapid$/, handler: { onRequestGet: pushVapid } },
    { re: /^\/api\/cron\/remind$/, handler: { onRequestGet: cronRemind } },
    { re: /^\/api\/admin\/stats$/, handler: adminStats },
    { re: /^\/api\/admin\/orders$/, handler: adminOrders },
    { re: /^\/api\/admin\/activate$/, handler: adminActivate },
    { re: /^\/api\/admin\/users$/, handler: adminUsers },
    { re: /^\/api\/admin\/tier$/, handler: adminTier },
    { re: /^\/api\/admin\/resetquota$/, handler: adminReset },
  ]

  for (const r of routes) {
    if (r.re.test(path)) {
      const fn = pick(r.handler, method)
      if (!fn) return new Response('Method not allowed', { status: 405 })
      return fn({ request, env, ctx })
    }
  }

  return new Response('Not found', { status: 404 })
}

export default {
  async fetch(request: Request, env: any, ctx: any): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      return dispatch(request, env, ctx)
    }
    // assets with SPA fallback
    const assetRes = await env.ASSETS.fetch(request)
    if (!assetRes.ok) {
      const indexRes = await env.ASSETS.fetch(new Request(new URL('/index.html', request.url)))
      return indexRes
    }
    return assetRes
  },
  async scheduled(event: any, env: any, ctx: any): Promise<void> {
    ctx.waitUntil(handleScheduled(env, event.scheduledTime))
  },
}

async function handleScheduled(env: any, scheduledTime: number): Promise<void> {
  await ensureSchema(env.DB)
  // WIB = UTC+7
  const wib = new Date(scheduledTime + 7 * 3600 * 1000)
  const hm = `${String(wib.getUTCHours()).padStart(2, '0')}:${String(wib.getUTCMinutes()).padStart(2, '0')}`
  const rows = await env.DB.prepare(
    'SELECT * FROM push_subscriptions WHERE aktif = 1 AND jam_pengingat = ?'
  ).bind(hm).all()

  const vapid = {
    publicKey: env.VAPID_PUBLIC_KEY || '',
    privateKey: env.VAPID_PRIVATE_KEY || '',
    subject: env.VAPID_SUBJECT || 'mailto:admin@example.com',
  }

  for (const r of (rows.results || []) as any[]) {
    await sendWebPush(
      { endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth },
      'Waktunya posting konten hari ini!',
      vapid
    )
  }
}