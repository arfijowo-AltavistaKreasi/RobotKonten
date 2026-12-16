import { ensureSchema, json } from '../_lib/db'
import { generateAIContent } from '../_lib/ai'
import { FREE_DAILY_LIMIT, FREE_UNLIMITED_UNTIL, isFreeUnlimited } from '../../shared/quota'

function today(): string { return new Date().toISOString().slice(0, 10) }

function autoHeadline(topic: string): string {
  const clean = topic.replace(/\s+/g, ' ').trim().toUpperCase()
  if (clean.length <= 34) return clean
  const cut = clean.slice(0, 34)
  const sp = cut.lastIndexOf(' ')
  return `${(sp > 10 ? cut.slice(0, sp) : cut).trim()}…`
}

async function getTier(db: any, userId: any): Promise<string> {
  if (!userId) return 'FREE'
  const row: any = await db.prepare('SELECT tier FROM users WHERE id = ?').bind(userId).first()
  return row?.tier || 'FREE'
}

export const onRequestPost: any = async (ctx: any) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }

  const { topik, user_id, brand, image, imageMime, audio, audioMime } = body || {}

  const hasMedia = !!(image || audio)
  if (!topik && !hasMedia) return json({ error: 'Topik atau foto/suara wajib' }, 400)

  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'anon'
  const identifier = user_id ? `u:${user_id}` : `ip:${ip}`
  const tier = await getTier(env.DB, user_id)
  const isPro = tier === 'PRO'
  const unlimited = !isPro && isFreeUnlimited()
  const limit = isPro ? 250 : FREE_DAILY_LIMIT

  const date = isPro ? new Date().toISOString().slice(0, 7) : today()
  const row: any = await env.DB.prepare('SELECT count FROM usage WHERE identifier = ? AND date = ?').bind(identifier, date).first()
  const used = row?.count || 0
  if (!unlimited && used >= limit) {
    return json({ error: 'Kuota harian habis', tier, used, limit, remaining: 0, unlimited: false, promoUntil: null }, 429)
  }

  const brief = (brand && (brand.brief_style || brand.brief)) || ''
  const brandName = (brand && brand.nama_brand) || ''
  const warna = (brand && brand.warna_utama) || '#800020'
  const topicText = topik || (image ? 'Foto produk yang diunggah' : 'Ide suara yang direkam')

  const textPrompt = `Kamu adalah strategist sosial media UMKM Indonesia level atas (pro copywriter). Buat konten untuk topik/ide: "${topicText}".
Brand: ${brandName}. Brief identitas & gaya: ${brief}. Warna utama: ${warna}.
${image ? 'Analisis detail produk pada foto yang dilampirkan (bentuk, warna, tekstur, kemasan, bahan) lalu buat konten yang relevan dengan produk tersebut.' : ''}
${audio ? 'Transkrip ide suara yang dilampirkan lalu racik menjadi paket konten.' : ''}

Hasilkan JSON valid tanpa markdown dengan field:
- caption: Caption Instagram persuasif dengan hook, highlight promo per baris, CTA natural, lalu placeholder "[NAMA KEDAI / ALAMAT]". Gunakan line break ganda antar bagian.
- hashtags: 5-7 hashtag relevan dipisah spasi.
- alt_text: deskripsi gambar untuk aksesibilitas.
- wa_broadcast: Pesan broadcast/status WhatsApp singkat & akrab (max ~400 karakter), dengan CTA.
- reels_script: Script video pendek Reels/TikTok dengan bagian Hook, Isi, CTA (format teks).
- promo_headline: Headline promo pendek HURUF KAPITAL max 34 karakter, boleh pakai "•".
- tips: 1 kalimat saran posting singkat.

Aturan: jangan mengarang harga/nama kedai/alamat yang tidak ada. Bahasa Indonesia natural. JSON valid.`

  const textRes = await generateAIContent({
    textPrompt,
    imageBase64: image,
    imageMime: imageMime || 'image/jpeg',
    audioBase64: audio,
    audioMime: audioMime || 'audio/webm',
  }, env)

  const promoHeadline = (textRes.promo_headline || autoHeadline(topicText)).slice(0, 48)

  await env.DB.prepare(
    'INSERT INTO usage (identifier, date, count) VALUES (?, ?, 1) ON CONFLICT(identifier, date) DO UPDATE SET count = count + 1'
  ).bind(identifier, date).run()

  const newUsed = used + 1
  return json({
    tier,
    used: newUsed,
    limit,
    remaining: unlimited ? limit : Math.max(0, limit - newUsed),
    unlimited,
    promoUntil: unlimited ? FREE_UNLIMITED_UNTIL : null,
    caption: textRes.caption,
    hashtags: textRes.hashtags,
    alt_text: textRes.alt_text,
    wa_broadcast: textRes.wa_broadcast || '',
    reels_script: textRes.reels_script || '',
    promo_headline: promoHeadline,
    tips: textRes.tips,
    provider: 'gemini-multimodal',
    ...(request.headers.get('x-debug') === '1' ? { debug: { text: textRes.errors || [] } } : {}),
  })
}
