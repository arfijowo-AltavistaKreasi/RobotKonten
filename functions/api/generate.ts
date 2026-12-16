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

  const { topik, user_id, brand, image, imageMime, audio, audioMime, hashtagCount } = body || {}
  const hc = Math.min(10, Math.max(1, Number(hashtagCount) || 5))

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

  const textPrompt = `Kamu adalah ahli strategi konten media sosial spesialis UMKM Indonesia. Tugasmu adalah mengubah 1 topik atau ide mentah dari pengguna menjadi 4 variasi caption yang dioptimalkan untuk Facebook, Instagram, TikTok, dan Threads sekaligus.

GAYA BAHASA & AUDIENS:
- Gunakan bahasa Indonesia yang alami, hangat, persuasif, dan membumi (seperti obrolan sehari-hari yang ramah, tidak kaku/terjemahan mesin).
- Sesuaikan sudut pandang untuk menarik pembeli lokal maupun pelanggan setia UMKM (tonjolkan manfaat nyata, kedekatan emosional, dan ajakan bertindak/CTA yang jelas tanpa terkesan memaksa).
- Gunakan emoji secukupnya agar ekspresif, namun tetap rapi.

ATURAN BATAS KARAKTER & STRUKTUR PER PLATFORM (WAJIB DIPATUHI):
1. facebook:
   - Target panjang: 300 - 800 karakter (batas keras: 5.000 karakter).
   - Hook wajib kuat di 250 karakter pertama sebelum tombol "Lihat selengkapnya".
   - Cocok untuk cerita singkat (storytelling), promo detail, dan interaksi komunitas/grup.
2. instagram:
   - Target panjang: 400 - 1.000 karakter (batas keras: 2.200 karakter).
   - Kalimat pertama wajib memancing rasa penasaran dalam 100 karakter pertama.
   - Pisahkan tiap poin dengan baris baru (\\n\\n) agar nyaman dibaca, ditutup ${hc} hashtag lokal/niche yang relevan.
3. tiktok:
   - Target panjang: 150 - 300 karakter (batas keras: 2.200 karakter).
   - Singkat, padat, mengandung kata kunci pencarian (SEO) di 80 karakter pertama, ditutup ${hc} hashtag.
4. threads:
   - Target panjang: maksimal 450 karakter per bagian (batas keras: 500 karakter).
   - Gaya obrolan santai/pemantik diskusi, tanpa daftar hashtag di akhir.
   - Kembalikan dalam bentuk array string. Jika 1 paragraf cukup (<= 450 karakter), cukup isi 1 elemen. Jika butuh penjelasan lebih panjang, pecah menjadi beberapa bagian utas (masing-masing wajib <= 450 karakter).

FORMAT OUTPUT WAJIB:
Kembalikan HANYA objek JSON murni yang valid tanpa teks pembuka, penutup, atau blok markdown. Gunakan struktur persis seperti ini:
{
  "strategi_singkat": "Penjelasan 1-2 kalimat mengapa sudut pandang dan hook ini dipilih untuk menarik target audiens.",
  "facebook": { "caption": "Isi caption Facebook lengkap...", "jumlah_karakter": 0 },
  "instagram": { "caption": "Isi caption Instagram lengkap...", "jumlah_karakter": 0 },
  "tiktok": { "caption": "Isi caption TikTok lengkap...", "jumlah_karakter": 0 },
  "threads": { "posts": ["Isi post Threads pertama (maks 450 karakter)..."] },
  "alt_text": "deskripsi gambar untuk aksesibilitas",
  "promo_headline": "HEADLINE PROMO HURUF KAPITAL MAKS 34 KARAKTER",
  "promo_headlines": ["varian headline 1", "varian headline 2", "varian headline 3"],
  "wa_broadcast": "Pesan broadcast WhatsApp singkat & akrab max ~400 karakter dengan CTA",
  "reels_script": "Script video pendek Reels/TikTok dengan bagian Hook, Isi, CTA",
  "tips": "1 kalimat saran posting singkat"
}

Topik/ide mentah: "${topicText}"
Brand: ${brandName}. Brief identitas & gaya: ${brief}. Warna utama: ${warna}.
${image ? 'Analisis detail produk pada foto yang dilampirkan (bentuk, warna, tekstur, kemasan, bahan) lalu buat konten yang relevan dengan produk tersebut.' : ''}
${audio ? 'Transkrip ide suara yang dilampirkan lalu racik menjadi paket konten.' : ''}

Aturan: jangan mengarang harga/nama kedai/alamat yang tidak ada. Bahasa Indonesia natural. JSON valid. jumlah_karakter harus sesuai panjang caption yang dihasilkan. promo_headlines berisi 3 varian headline berbeda untuk A/B testing.`

  const textRes = await generateAIContent({
    textPrompt,
    imageBase64: image,
    imageMime: imageMime || 'image/jpeg',
    audioBase64: audio,
    audioMime: audioMime || 'audio/webm',
  }, env)

  const promoHeadline = (textRes.promo_headline || autoHeadline(topicText)).slice(0, 48)
  const promoHeadlines = (textRes.promo_headlines && textRes.promo_headlines.length)
    ? textRes.promo_headlines.map((h: string) => h.slice(0, 48))
    : [promoHeadline]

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
    promo_headlines: promoHeadlines,
    tips: textRes.tips,
    strategi_singkat: textRes.strategi_singkat || '',
    facebook: textRes.facebook,
    instagram: textRes.instagram,
    tiktok: textRes.tiktok,
    threads: textRes.threads,
    provider: 'gemini-multimodal',
    ...(request.headers.get('x-debug') === '1' ? { debug: { text: textRes.errors || [] } } : {}),
  })
}