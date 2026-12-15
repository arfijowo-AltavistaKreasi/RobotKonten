import { ensureSchema, json } from '../../_lib/db'
import { sendWebPush } from '../../_lib/webpush'

interface Env {
  DB: D1Database
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
}

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { env } = ctx
  await ensureSchema(env.DB)
  const now = new Date()
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const rows = await env.DB.prepare(
    'SELECT * FROM push_subscriptions WHERE aktif = 1 AND jam_pengingat = ?'
  ).bind(hm).all()

  const vapid = {
    publicKey: env.VAPID_PUBLIC_KEY || '',
    privateKey: env.VAPID_PRIVATE_KEY || '',
    subject: env.VAPID_SUBJECT || 'mailto:admin@example.com',
  }

  let sent = 0
  for (const r of (rows.results || []) as any[]) {
    const ok = await sendWebPush(
      { endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth },
      'Waktunya posting konten hari ini!',
      vapid
    )
    if (ok) sent++
  }
  return json({ ok: true, time: hm, due: (rows.results || []).length, sent })
}