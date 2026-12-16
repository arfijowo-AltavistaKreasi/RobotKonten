import { ensureSchema, json } from '../_lib/db'
import { generateRawText } from '../_lib/ai'

export const onRequestPost: any = async (ctx: any) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { brand, image, imageMime } = body || {}
  const brief = (brand && (brand.brief_style || brand.brief)) || ''
  const brandName = (brand && brand.nama_brand) || ''
  const bidang = (brand && brand.bidang_usaha) || ''

  const prompt = `Kamu adalah asisten konten sosial media UMKM. Buat 30 ide topik konten harian untuk brand "${brandName}" bidang ${bidang}. Brief: ${brief}.
${image ? 'Analisis foto produk unggulan yang dilampirkan dan buat topik yang relevan dengan produk tersebut.' : ''}
Hasilkan JSON valid tanpa markdown: {"topics":["topik 1","topik 2",...,"topik 30"]} dengan tepat 30 topik singkat.`

  const parts: any[] = [{ text: prompt }]
  if (image) parts.push({ inlineData: { mimeType: imageMime || 'image/jpeg', data: image } })

  const { text } = await generateRawText(parts, env)

  let topics: string[] = []
  const raw = text || ''
  const m = raw.match(/\{[\s\S]*\}/)
  if (m) {
    try {
      const obj = JSON.parse(m[0])
      if (Array.isArray(obj.topics)) topics = obj.topics.map((t: any) => String(t))
    } catch {}
  }
  if (topics.length < 30) {
    topics = raw.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 30)
  }
  while (topics.length < 30) topics.push(`Topik ${topics.length + 1}`)
  topics = topics.slice(0, 30)
  return json({ topics })
}
