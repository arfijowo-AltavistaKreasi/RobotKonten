function b64encodeBytes(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

export async function readStreamToB64(stream: any): Promise<string> {
  if (stream && typeof stream === 'string') return stream
  if (stream && stream.image) return stream.image
  if (stream && stream.b64_json) return stream.b64_json
  if (stream && stream.base64) return stream.base64
  let reader: any = null
  if (stream && typeof stream.getReader === 'function') reader = stream.getReader()
  else if (stream && stream.body && typeof stream.body.getReader === 'function') reader = stream.body.getReader()
  if (!reader) {
    if (stream instanceof ArrayBuffer) return b64encodeBytes(new Uint8Array(stream))
    if (stream instanceof Uint8Array) return b64encodeBytes(stream)
    throw new Error('Unsupported stream')
  }
  const chunks: Uint8Array[] = []
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) chunks.push(value instanceof Uint8Array ? value : new Uint8Array(value))
  }
  const total = chunks.reduce((a, c) => a + c.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const c of chunks) { out.set(c, off); off += c.length }
  return b64encodeBytes(out)
}

export function dimsForRatio(ratio: string): { width: number; height: number } {
  if (ratio === '4:5') return { width: 896, height: 1120 }
  return { width: 1024, height: 1024 }
}

export interface TextResult {
  caption: string
  hashtags: string
  alt_text: string
  image_prompt: string
  promo_headline: string
  tips: string
  wa_broadcast?: string
  reels_script?: string
  errors?: string[]
}

function errText(e: unknown): string {
  if (e instanceof Error) return e.message || String(e)
  return String(e)
}

const GEMINI_TEXT_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash']
const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']

export async function generateRawText(parts: any[], env: any): Promise<{ text: string; errors: string[] }> {
  const errs: string[] = []
  const hasMedia = parts.some((p) => p && p.inlineData)

  // 1. Gemini multimodal/text
  if (env.API_KEY_GEMINI) {
    for (const model of GEMINI_TEXT_MODELS) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'x-goog-api-key': env.API_KEY_GEMINI, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.8 },
          }),
          signal: AbortSignal.timeout(45000),
        })
        if (r.ok) {
          const d: any = await r.json()
          const ps: any[] = d?.candidates?.[0]?.content?.parts || []
          const t = ps.map((p) => p?.text || '').join('')
          if (t && t.trim()) {
            console.log(`generateRawText: provider=gemini model=${model}`)
            return { text: t, errors: errs }
          }
          errs.push(`gemini ${model}: empty text`)
        } else {
          const body = (await r.text().catch(() => '')).slice(0, 400)
          errs.push(`gemini ${model} HTTP ${r.status}: ${body}`)
          console.error(`generateRawText: Gemini ${model} HTTP`, r.status, body)
          if (r.status === 404 || r.status === 400 || r.status === 429 || r.status === 503) continue
          break
        }
      } catch (e) {
        errs.push(`gemini ${model}: ${errText(e)}`)
        console.error(`generateRawText: Gemini ${model} failed:`, errText(e))
        break
      }
    }
  } else {
    errs.push('gemini: API_KEY_GEMINI not set')
  }

  // 2 & 3. Groq (text-only fallback, skip if media present)
  if (!hasMedia) {
    const groqKeys = [env.RobotKonten_Groq_API_1, env.RobotKonten_Groq_API_2].filter(Boolean) as string[]
    const textPrompt = parts.map((p) => (p && p.text) || '').join('\n')
    for (const key of groqKeys) {
      for (const model of GROQ_MODELS) {
        try {
          const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model,
              messages: [{ role: 'user', content: textPrompt }],
              temperature: 0.7,
              max_tokens: 4096,
              reasoning_effort: 'low',
            }),
            signal: AbortSignal.timeout(25000),
          })
          if (r.ok) {
            const d: any = await r.json()
            const t = d?.choices?.[0]?.message?.content
            if (t && t.trim()) {
              console.log(`generateRawText: provider=groq model=${model}`)
              return { text: t, errors: errs }
            }
            errs.push(`groq ${model}: empty text`)
          } else {
            const body = (await r.text().catch(() => '')).slice(0, 400)
            errs.push(`groq ${model} HTTP ${r.status}: ${body}`)
            console.error(`generateRawText: Groq ${model} HTTP`, r.status, body)
            if (r.status === 404 || /model_not_found|does not exist/i.test(body)) continue
            break
          }
        } catch (e) {
          errs.push(`groq ${model}: ${errText(e)}`)
          console.error(`generateRawText: Groq ${model} failed:`, errText(e))
          break
        }
      }
    }

    // 4. OpenRouter
    if (env.RobotKonten_OR_API) {
      try {
        const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${env.RobotKonten_OR_API}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'openrouter/free',
            messages: [{ role: 'user', content: textPrompt }],
          }),
          signal: AbortSignal.timeout(30000),
        })
        if (r.ok) {
          const d: any = await r.json()
          const t = d?.choices?.[0]?.message?.content
          if (t && t.trim()) { console.log('generateRawText: provider=openrouter'); return { text: t, errors: errs } }
          errs.push('openrouter: empty text')
        } else {
          const body = (await r.text().catch(() => '')).slice(0, 400)
          errs.push(`openrouter HTTP ${r.status}: ${body}`)
          console.error('generateRawText: OpenRouter HTTP', r.status, body)
        }
      } catch (e) { errs.push('openrouter: ' + errText(e)); console.error('generateRawText: OpenRouter failed:', errText(e)) }
    } else {
      errs.push('openrouter: RobotKonten_OR_API not set')
    }
  }

  return { text: '', errors: errs }
}

export async function generateText(prompt: string, env: any): Promise<TextResult> {
  const { text, errors } = await generateRawText([{ text: prompt }], env)
  if (text) return parseText(text)
  return {
    caption: 'Caption otomatis tidak tersedia saat ini. Silakan coba lagi.',
    hashtags: '#RobotKonten',
    alt_text: 'Gambar konten sosial media.',
    image_prompt: '',
    promo_headline: '',
    tips: '',
    errors,
  }
}

export async function generateAIContent(input: {
  textPrompt: string
  imageBase64?: string
  imageMime?: string
  audioBase64?: string
  audioMime?: string
}, env: any): Promise<TextResult> {
  const parts: any[] = []
  if (input.textPrompt) parts.push({ text: input.textPrompt })
  if (input.imageBase64) {
    parts.push({ inlineData: { mimeType: input.imageMime || 'image/jpeg', data: input.imageBase64 } })
  }
  if (input.audioBase64) {
    parts.push({ inlineData: { mimeType: input.audioMime || 'audio/webm', data: input.audioBase64 } })
  }
  const { text, errors } = await generateRawText(parts, env)
  if (text) {
    const r = parseText(text)
    r.errors = errors
    return r
  }
  return {
    caption: 'Caption otomatis tidak tersedia saat ini. Silakan coba lagi.',
    hashtags: '#RobotKonten',
    alt_text: 'Gambar konten sosial media.',
    image_prompt: '',
    promo_headline: '',
    tips: '',
    wa_broadcast: '',
    reels_script: '',
    errors,
  }
}

function cleanCaption(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}

function extractStringField(text: string, field: string): string {
  const re = new RegExp(`"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, 's')
  const m = text.match(re)
  if (!m) return ''
  try { return String(JSON.parse(`"${m[1]}"`)).trim() } catch { return m[1].trim() }
}

function parseText(raw: string): TextResult {
  const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '')
  const m = cleaned.match(/\{[\s\S]*\}/)
  let obj: any = null
  if (m) {
    try { obj = JSON.parse(m[0]) } catch {
      try {
        let safe = ''
        for (let i = 0; i < m[0].length; i++) {
          const ch = m[0][i]
          const code = m[0].charCodeAt(i)
          if (code < 32) safe += ch === '\n' ? '\\n' : ch === '\r' ? '\\r' : ch === '\t' ? '\\t' : ' '
          else safe += ch
        }
        obj = JSON.parse(safe)
      } catch {}
    }
  }
  if (obj && obj.caption) {
    return {
      caption: cleanCaption(String(obj.caption || '').trim()),
      hashtags: String(obj.hashtags || '').trim(),
      alt_text: String(obj.alt_text || '').trim(),
      image_prompt: String(obj.image_prompt || '').trim(),
      promo_headline: String(obj.promo_headline || '').trim(),
      tips: String(obj.tips || '').trim(),
      wa_broadcast: String(obj.wa_broadcast || obj.whatsapp || '').trim(),
      reels_script: String(obj.reels_script || obj.tiktok_script || obj.script || '').trim(),
    }
  }
  const caption = extractStringField(cleaned, 'caption')
  if (caption) {
    return {
      caption: cleanCaption(caption),
      hashtags: extractStringField(cleaned, 'hashtags') || '#RobotKonten',
      alt_text: extractStringField(cleaned, 'alt_text'),
      image_prompt: extractStringField(cleaned, 'image_prompt'),
      promo_headline: extractStringField(cleaned, 'promo_headline'),
      tips: extractStringField(cleaned, 'tips'),
      wa_broadcast: extractStringField(cleaned, 'wa_broadcast') || extractStringField(cleaned, 'whatsapp'),
      reels_script: extractStringField(cleaned, 'reels_script') || extractStringField(cleaned, 'tiktok_script'),
    }
  }
  return {
    caption: raw.trim(),
    hashtags: '#RobotKonten',
    alt_text: 'Gambar konten sosial media.',
    image_prompt: '',
    promo_headline: '',
    tips: '',
    wa_broadcast: '',
    reels_script: '',
  }
}
