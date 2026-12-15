import { ensureSchema, json } from '../_lib/db'
import { generateText, generateImage } from '../_lib/ai'
import { FREE_DAILY_LIMIT, FREE_UNLIMITED_UNTIL, isFreeUnlimited } from '../../shared/quota'

function today(): string { return new Date().toISOString().slice(0, 10) }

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

  const { topik, ratio, user_id, brand } = body || {}
  if (!topik) return json({ error: 'Topik wajib' }, 400)

  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'anon'
  const identifier = user_id ? `u:${user_id}` : `ip:${ip}`
  const tier = await getTier(env.DB, user_id)
  const isPro = tier === 'PRO'
  const unlimited = !isPro && isFreeUnlimited()
  const limit = isPro ? 250 : FREE_DAILY_LIMIT

  // quota check
  const date = isPro ? new Date().toISOString().slice(0, 7) : today()
  const row: any = await env.DB.prepare('SELECT count FROM usage WHERE identifier = ? AND date = ?').bind(identifier, date).first()
  const used = row?.count || 0
  if (!unlimited && used >= limit) {
    return json({ error: 'Kuota harian habis', tier, used, limit, remaining: 0, unlimited: false, promoUntil: null }, 429)
  }

  const brief = (brand && (brand.brief_style || brand.brief)) || ''
  const brandName = (brand && brand.nama_brand) || ''
  const warna = (brand && brand.warna_utama) || '#800020'

  const textPrompt = `Kamu adalah admin sosial media UMKM Indonesia yang ramah dan santai. Buat konten untuk topik: "${topik}".
Brand: ${brandName}. Brief identitas & gaya: ${brief}. Warna utama: ${warna}.

Aturan caption:
- Tulis seperti admin UMKM asli: hangat, akrab, conversational, pakai sapaan santai seperti "kamu" atau "kalian".
- Pakai bahasa Indonesia sehari-hari yang natural. Hindari kata kaku atau formal iklan seperti "Belanja", "Diskon besar-besaran", "dapatkan segera", "nikmati", atau "buruan miliki".
- Sebut detail promo dengan jelas dan natural. Contoh: "Khusus order jam 1 siang – 5 sore", "Gratis donat kampung hangat buat 20 pembeli pertama", "Yuk merapat sebelum kehabisan!".
- Tulis kalimat yang wajar dan enak dibaca. Jangan membalik urutan kata atau memakai frasa aneh seperti "seru-seru kehabisan".
- Pakai sapaan "Hai" atau langsung ke promo; jangan pakai "Hey".
- Jangan mengarang harga, waktu, atau detail promo yang tidak ada di topik.
- Caption 2-4 kalimat, siap posting.

Aturan image_prompt:
- Tulis SATU prompt bahasa Inggris yang sangat deskriptif untuk model gambar.
- Terjemahkan istilah makanan/produk Indonesia secara akurat ke objek visual Inggris, bukan kata per kata. Contoh: "donat kampung" -> "classic golden-brown sugar-dusted ring donut"; "es kopi susu gula aren" -> "iced palm sugar milk coffee in an unbranded plain transparent plastic cup"; "gorengan" -> "Indonesian fried fritters"; "es teh manis" -> "iced sweet tea in a plain unbranded glass".
- Jelaskan objek utama, jumlah, tekstur, suhu, dan suasana. Pastikan semua objek yang disebut di topik muncul (contoh: donat kampung harus digambar sebagai donat, bukan buah).
- Wajib polos tanpa merek: kemasan, cup, atau gelas punya permukaan kosong polos, tanpa logo, tanpa cetakan, dan tanpa tulisan apa pun.
- Letakkan setiap objek secara wajar di meja atau piring. Jangan menumpuk makanan di atas cup atau gelas.
- Akhiri dengan: "plain unbranded packaging, no text, no brand label, no typography, no letters, no watermark, clean commercial food photography, natural cafe lighting".
- Jangan sebut harga, promo, atau ajakan dalam image_prompt.

Aturan promo_headline:
- Headline promo pendek dan punchy, maksimal 34 karakter, HURUF KAPITAL, boleh pakai "•". Contoh: "JUMAT BERKAH • KOPI 12RB".
- Ambil inti promo saja. Jangan tambah info yang tidak ada di topik.

Hasilkan JSON valid tanpa markdown dengan field:
{"caption":"...","hashtags":"#tag1 #tag2 #tag3","alt_text":"deskripsi gambar untuk aksesibilitas","image_prompt":"descriptive English visual prompt","promo_headline":"HEADLINE SINGKAT"}`

  const textRes = await generateText(textPrompt, env)

  const fallbackImagePrompt = `Professional commercial food photography of the product described here: ${topik}. Accurate visual objects, plain unbranded packaging, no text, no brand label, no typography, no letters, no watermark, clean commercial food photography, natural cafe lighting.`
  const baseImagePrompt = textRes.image_prompt || fallbackImagePrompt
  const cleanConstraints = 'plain unbranded packaging, no text, no brand label, no typography, no letters, no watermark, clean commercial food photography, natural cafe lighting'
  const imagePrompt = `Clean commercial food photo. Every cup, bottle, wrapper, and package is completely blank with zero printed words, zero lettering, and zero logo. ${baseImagePrompt}. ${cleanConstraints}.`

  const imageB64 = await generateImage(imagePrompt, ratio || '1:1', env)

  const fallbackHeadline = (() => {
    const clean = topik.replace(/\s+/g, ' ').trim().toUpperCase()
    if (clean.length <= 34) return clean
    const cut = clean.slice(0, 34)
    const sp = cut.lastIndexOf(' ')
    return `${(sp > 10 ? cut.slice(0, sp) : cut).trim()}…`
  })()
  const promoHeadline = (textRes.promo_headline || fallbackHeadline).slice(0, 48)

  // increment quota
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
    promo_headline: promoHeadline,
    image_base64: imageB64,
    mime_type: 'image/png',
  })
}