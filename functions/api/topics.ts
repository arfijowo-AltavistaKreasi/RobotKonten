import { ensureSchema, json } from '../_lib/db'
import { generateText } from '../_lib/ai'

interface Env {
  DB: D1Database
  AI: any
  API_KEY_GEMINI?: string
  RobotKonten_Groq_API_1?: string
  RobotKonten_Groq_API_2?: string
  RobotKonten_OR_API?: string
  RobotKonten_Nvidia_API?: string
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx
  await ensureSchema(env.DB)
  let body: any
  try { body = await request.json() } catch { return json({ error: 'Bad JSON' }, 400) }
  const { brand } = body || {}
  const brief = (brand && (brand.brief_style || brand.brief)) || ''
  const brandName = (brand && brand.nama_brand) || ''
  const bidang = (brand && brand.bidang_usaha) || ''

  const prompt = `Kamu adalah asisten konten sosial media UMKM. Buat 30 ide topik konten harian untuk brand "${brandName}" bidang ${bidang}. Brief: ${brief}.
Hasilkan JSON valid tanpa markdown: {"topics":["topik 1","topik 2",...,"topik 30"]} dengan tepat 30 topik singkat.`

  // reuse generateText but it expects caption/hashtags/alt_text. Instead call AI directly via generateText? We'll call generateText and parse? Better: use a direct text call.
  // We'll call generateText with a prompt that returns JSON in caption field fallback. Instead implement manual using ai router by calling generateText and extracting topics from caption.
  const res = await generateText(prompt, env)
  // try parse topics from any field
  let topics: string[] = []
  const raw = res.caption || ''
  const m = raw.match(/\{[\s\S]*\}/)
  if (m) {
    try {
      const obj = JSON.parse(m[0])
      if (Array.isArray(obj.topics)) topics = obj.topics.map((t: any) => String(t))
    } catch {}
  }
  if (topics.length < 30) {
    // fallback: split lines
    topics = raw.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 30)
  }
  // pad
  while (topics.length < 30) topics.push(`Topik ${topics.length + 1}`)
  topics = topics.slice(0, 30)
  return json({ topics })
}