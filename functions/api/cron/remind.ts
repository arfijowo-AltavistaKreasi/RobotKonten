import { ensureSchema, json } from '../../_lib/db'
import { sendWebPush } from '../../_lib/webpush'

export const onRequestGet: any = async (ctx: any) => {
  const { env } = ctx
  await ensureSchema(env.DB)
  const wib = new Date(Date.now() + 7 * 3600 * 1000)
  const hm = `${String(wib.getUTCHours()).padStart(2, '0')}:${String(wib.getUTCMinutes()).padStart(2, '0')}`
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