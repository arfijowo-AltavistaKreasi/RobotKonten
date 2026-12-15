import { ensureSchema, json } from '../_lib/db'
import { generateText, generateImage } from '../_lib/ai'

interface Env {
  DB: D1Database
  AI: any
  API_KEY_GEMINI?: string
  RobotKonten_Groq_API_1?: string
  RobotKonten_Groq_API_2?: string
  RobotKonten_OR_API?: string
  RobotKonten_Nvidia_API?: string
}

function today(): string { return new Date().toISOString().slice(0, 10) }

async function getTier(db: D1Database, userId: any): Promise<string> {
  if (!userId) return 'FREE'
  const row: any = await db.prepare('SELECT tier FROM users WHERE id = ?').bind(userId).first()
  return row?.tier || 'FREE'
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }

  const { topik, ratio, user_id, brand } = body || {}
  if (!topik) return json({ error: 'Topik wajib' }, 400)

  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'anon'
  const identifier = user_id ? `u:${user_id}` : `ip:${ip}`
  const tier = await getTier(env.DB, user_id)
  const limit = tier === 'PRO' ? 100 : 3

  // quota check
  const date = today()
  const row: any = await env.DB.prepare('SELECT count FROM usage WHERE identifier = ? AND date = ?').bind(identifier, date).first()
  const used = row?.count || 0
  if (used >= limit) {
    return json({ error: 'Kuota harian habis', tier, used, limit, remaining: 0 }, 429)
  }

  const brief = (brand && (brand.brief_style || brand.brief)) || ''
  const brandName = (brand && brand.nama_brand) || ''
  const warna = (brand && brand.warna_utama) || '#800020'

  const textPrompt = `Kamu adalah asisten konten sosial media UMKM. Buat konten untuk topik: "${topik}".
Brand: ${brandName}. Brief identitas & gaya: ${brief}. Warna utama: ${warna}.
Hasilkan JSON valid tanpa markdown dengan field:
{"caption":"caption menarik dengan ajakan beli","hashtags":"#tag1 #tag2 #tag3","alt_text":"deskripsi gambar untuk aksesibilitas"}`

  const imagePrompt = `Foto produk/promosi profesional untuk: ${topik}. ${brief}. Gaya visual konsisten dengan brand. Pencahayaan hangat, komposisi rapi, siap posting sosial media. Tanpa teks.`

  const [textRes, imageB64] = await Promise.all([
    generateText(textPrompt, env),
    generateImage(imagePrompt, ratio || '1:1', env),
  ])

  // increment quota
  await env.DB.prepare(
    'INSERT INTO usage (identifier, date, count) VALUES (?, ?, 1) ON CONFLICT(identifier, date) DO UPDATE SET count = count + 1'
  ).bind(identifier, date).run()

  const newUsed = used + 1
  return json({
    tier,
    used: newUsed,
    limit,
    remaining: Math.max(0, limit - newUsed),
    caption: textRes.caption,
    hashtags: textRes.hashtags,
    alt_text: textRes.alt_text,
    image_base64: imageB64,
    mime_type: 'image/png',
  })
}