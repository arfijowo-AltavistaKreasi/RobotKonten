import { ensureSchema, json } from '../_lib/db'
import { generateText, generateImageCloudflare, generateImagePollinations } from '../_lib/ai'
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

  const { topik, user_id, brand, forcePollinations, imagePrompt } = body || {}

  // Force Pollinations fallback (called by client after Horde failure).
  if (forcePollinations) {
    const prompt = imagePrompt || (topik ? `Photorealistic commercial food photography of: ${topik}.` : '')
    const b64 = await generateImagePollinations(prompt, env)
    const imageMime = b64.startsWith('/9j/') ? 'image/jpeg' : 'image/png'
    return json({
      provider: 'pollinations-fallback',
      image_base64: b64,
      mime_type: imageMime,
    })
  }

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

  const textPrompt = `Kamu adalah strategist sosial media UMKM Indonesia level atas (pro copywriter). Buat konten untuk topik: "${topik}".
Brand: ${brandName}. Brief identitas & gaya: ${brief}. Warna utama: ${warna}.

Aturan caption (standar profesional siap posting):
- Tulis seperti copywriter IG/TikTok UMKM terbaik: hangat, akrab, conversational, pakai sapaan santai "kamu" atau "kalian".
- Struktur caption:
  1) Hook scroll-stopping di baris pertama (1 kalimat pendek yang bikin berhenti scroll, boleh pakai emoji).
  2) Baris kosong, lalu highlight promo, tiap poin dipisah baris baru dengan emoji (misal 🧋, 🍩, ⏰, 💸).
  3) Baris kosong, lalu CTA natural seperti penulis asli Indonesia, contoh: "Tag teman ngopi kamu!" atau "Yuk mampir sebelum kehabisan!" atau "Ajak teman ngopi juga, ya!". CTA harus enak dibaca dan tidak rancu. Jangan susun kata secara canggung seperti "bareng teman ngopi kamu" atau "seru-seru kehabisan". Kalau ragu, pakai CTA yang pendek dan jelas.
  4) Baris kosong, lalu tulis PERSIS "[NAMA KEDAI / ALAMAT]" sebagai placeholder. Jangan pernah menggantinya dengan nama kedai atau alamat karangan.
- WAJIB gunakan line break ganda (\\n\\n) antar bagian dan \\n untuk daftar poin. Jangan menumpuk semua teks dalam satu paragraf.
- Bahasa Indonesia sehari-hari yang natural dan enak dibaca. Hindari kata kaku/formal iklan seperti "Belanja", "Diskon besar-besaran", "dapatkan segera", "nikmati", atau "buruan miliki". Jangan pakai "Hey".
- Jangan mengarang harga, waktu, nama kedai, alamat, atau detail promo yang tidak ada di topik. Hanya pakai data dari topik dan brief brand.
- Jangan menulis hashtag di dalam caption; taruh di field hashtags.

Aturan hashtags:
- 5-7 hashtag relevan berbahasa Indonesia, dipisah spasi. Kombinasi: hashtag promo/kuliner lokal, jenis produk, dan hashtag UMKM. Contoh: #jumatberkah #kopisusu #kulinerlokalsemarang #umkmindonesia #promokopi #ngopidulu.

Aturan tips:
- Tulis 1 kalimat saran posting yang singkat dan actionable untuk admin UMKM, tanpa emoji di awal. Contoh: "Posting jam 11.30 siang saat orang mulai cari makan, tambahkan lokasi kedai biar mudah ditemukan.".

Aturan image_prompt (untuk fotografi komersial studio-grade):
- Tulis SATU prompt bahasa Inggris yang sangat detail dan menggugah selera (appetizing), seperti brief fotografer produk profesional.
- Terjemahkan SETIAP item di topik ke objek visual Inggris yang akurat, bukan kata per kata. Contoh pemetaan:
  * "es kopi susu gula aren" -> "a tall clear unbranded glass of iced palm sugar milk coffee with rich coffee-milk swirls and visible ice cubes"
  * "donat kampung hangat" -> "a small ceramic plate of warm golden-brown sugar-dusted traditional ring donuts with gentle steam"
  * "gorengan" -> "a plate of Indonesian golden fried fritters"
  * "es teh manis" -> "a tall plain glass of iced sweet tea"
- SEMUA item yang disebut di topik WAJIB muncul sebagai objek nyata. Jangan ada yang hilang atau tertukar (donat harus donat, bukan buah).
- Tetapkan satu adegan realistis: letakkan objek utama di atas meja kayu hangat cafe (warm wooden cafe table), pencahayaan jendela alami lembut (soft natural window light), latar belakang cafe bokeh, sudut 45 derajat, foto dengan lensa 85mm, shallow depth of field, tekstur makanan terlihat nyata (gula halus di donat, tetesan embun di gelas minuman dingin).
- Aturan suhu minuman: minuman es/dingin WAJIB tanpa uap sama sekali, hanya tetesan embun/kondensasi di luar gelas dan es batu. Uap lembut hanya boleh disebut untuk makanan atau minuman panas (misal kopi panas atau gorengan baru diangkat). Jangan pernah menaruh uap di atas gelas es.
- Hasilkan setara contoh ini untuk topik di atas: "Commercial food photography: a tall clear unbranded glass of iced palm sugar milk coffee with rich coffee-milk swirls next to a small ceramic plate of warm golden-brown sugar-dusted traditional ring donuts with gentle steam, on a warm wooden cafe table, soft natural window light, cozy bokeh cafe background, 45-degree angle, 85mm lens, shallow depth of field, photorealistic, highly detailed textures".
- Wajib polos tanpa merek: semua gelas, botol, cup, bungkus, piring, dan kemasan kosong tanpa logo, tanpa cetakan, tanpa label.
- JANGAN pernah minta teks, tulisan, huruf, angka, caption, harga, poster, atau watermark di dalam foto.
- Jangan sebut harga, promo, atau ajakan dalam image_prompt.
- Akhiri image_prompt dengan: "photorealistic commercial food photography, 85mm lens, shallow depth of field, soft natural window light, warm wooden cafe table, bokeh cafe background, iced drinks with condensation droplets and no steam, no text, no words, no letters, no labels, no logos, no watermark, plain unbranded glass and packaging".

Aturan promo_headline:
- Headline promo pendek dan punchy, maksimal 34 karakter, HURUF KAPITAL, boleh pakai "•". Contoh: "JUMAT BERKAH • KOPI 12RB".
- Ambil inti promo saja. Jangan tambah info yang tidak ada di topik.

Hasilkan JSON valid tanpa markdown dengan field:
{"caption":"...","hashtags":"#tag1 #tag2 #tag3 #tag4 #tag5","alt_text":"deskripsi gambar untuk aksesibilitas","image_prompt":"detailed English commercial photography prompt","promo_headline":"HEADLINE SINGKAT","tips":"1 kalimat saran posting"}`
  const textRes = await generateText(textPrompt, env)

  const fallbackImagePrompt = `Photorealistic commercial food photography of: ${topik}. Real appetizing food and drinks arranged naturally on a warm wooden cafe table, soft natural window light, cozy bokeh cafe background, 85mm lens, shallow depth of field, rich realistic textures.`
  const baseImagePrompt = textRes.image_prompt || fallbackImagePrompt
  const cleanConstraints = 'photorealistic commercial food photography, 85mm lens, shallow depth of field, soft natural window light, warm wooden cafe table, bokeh cafe background, iced drinks with condensation droplets and no steam, no text, no words, no letters, no labels, no logos, no watermark, plain unbranded glass and packaging'
  const fullImagePrompt = `Photorealistic commercial food photo. Every cup, bottle, wrapper, plate, and package is completely blank with zero printed words, zero lettering, and zero logo. No text, no words, no letters, no labels, no watermark, no signage anywhere in the image. Cold or iced drinks have condensation droplets on the glass and absolutely no steam or smoke rising from them. ${baseImagePrompt}. ${cleanConstraints}.`

  // Append the posting tip to the caption as a clean closing section.
  if (textRes.tips && !/tips posting/i.test(textRes.caption)) {
    const base = textRes.caption.replace(/\s+$/, '')
    const tipsBlock = `💡 Tips Posting: ${textRes.tips}`
    textRes.caption = base ? `${base}\n\n${tipsBlock}` : tipsBlock
  }

  const imageErrors: string[] = []
  const cfB64 = await generateImageCloudflare(fullImagePrompt, env, imageErrors)

  if (cfB64 && cfB64.length > 100) {
    const imageMime = cfB64.startsWith('/9j/') ? 'image/jpeg' : 'image/png'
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
      image_base64: cfB64,
      mime_type: imageMime,
      provider: 'cloudflare-flux-schnell',
      ...(request.headers.get('x-debug') === '1' ? { debug: { text: textRes.errors || [], image: imageErrors } } : {}),
    })
  }

  // Cloudflare failed: hand off to client-side AI Horde.
  const hordeApiKey = env.RobotKonten_Horde_AI || '0000000000'
  const fallbackHeadline = (() => {
    const clean = topik.replace(/\s+/g, ' ').trim().toUpperCase()
    if (clean.length <= 34) return clean
    const cut = clean.slice(0, 34)
    const sp = cut.lastIndexOf(' ')
    return `${(sp > 10 ? cut.slice(0, sp) : cut).trim()}…`
  })()
  const promoHeadline = (textRes.promo_headline || fallbackHeadline).slice(0, 48)

  // increment quota (text already generated)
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
    fallbackToClientHorde: true,
    imagePrompt: fullImagePrompt,
    hordeApiKey,
    ...(request.headers.get('x-debug') === '1' ? { debug: { text: textRes.errors || [], image: imageErrors } } : {}),
  })
}