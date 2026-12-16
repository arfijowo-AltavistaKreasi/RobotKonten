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
  errors?: string[]
}

function errText(e: unknown): string {
  if (e instanceof Error) return e.message || String(e)
  return String(e)
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms)
    p.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e) },
    )
  })
}

// Model IDs. Prioritize gemini-2.5-flash (with gemini-2.0-flash fallback) to avoid 429 limits.
const GEMINI_TEXT_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash']
const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
const WORKERS_TEXT_MODELS = ['@cf/qwen/qwen3.8-27b', '@cf/deepseek-ai/deepseek-v4.1-flash-1017']
// Image generation: NVIDIA NIM (RobotKonten_Nvidia_API) is primary; client-side AI Horde then Smart Canvas poster fallback.

export async function generateText(prompt: string, env: any): Promise<TextResult> {
  const errs: string[] = []

  // 1. Gemini
  if (env.API_KEY_GEMINI) {
    for (const model of GEMINI_TEXT_MODELS) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'x-goog-api-key': env.API_KEY_GEMINI, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.8 },
          }),
          signal: AbortSignal.timeout(35000),
        })
        if (r.ok) {
          const d: any = await r.json()
          const parts: any[] = d?.candidates?.[0]?.content?.parts || []
          const t = parts.map((p) => p?.text || '').join('')
          if (t && t.trim()) {
            console.log(`generateText: provider=gemini model=${model}`)
            return parseText(t)
          }
          errs.push(`gemini ${model}: empty text`)
        } else {
          const body = (await r.text().catch(() => '')).slice(0, 400)
          errs.push(`gemini ${model} HTTP ${r.status}: ${body}`)
          console.error(`generateText: Gemini ${model} HTTP`, r.status, body)
          // Try the next Gemini model when this model ID is missing or rate-limited.
          if (r.status === 404 || r.status === 400 || r.status === 429 || r.status === 503) continue
          break
        }
      } catch (e) {
        errs.push(`gemini ${model}: ${errText(e)}`)
        console.error(`generateText: Gemini ${model} failed:`, errText(e))
        break
      }
    }
  } else {
    errs.push('gemini: API_KEY_GEMINI not set')
  }

  // 2 & 3. Groq (rotasi 2 key)
  const groqKeys = [env.RobotKonten_Groq_API_1, env.RobotKonten_Groq_API_2].filter(Boolean) as string[]
  for (const key of groqKeys) {
    for (const model of GROQ_MODELS) {
      try {
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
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
            console.log(`generateText: provider=groq model=${model}`)
            return parseText(t)
          }
          errs.push(`groq ${model}: empty text`)
        } else {
          const body = (await r.text().catch(() => '')).slice(0, 400)
          errs.push(`groq ${model} HTTP ${r.status}: ${body}`)
          console.error(`generateText: Groq ${model} HTTP`, r.status, body)
          if (r.status === 404 || /model_not_found|does not exist/i.test(body)) continue
          break
        }
      } catch (e) {
        errs.push(`groq ${model}: ${errText(e)}`)
        console.error(`generateText: Groq ${model} failed:`, errText(e))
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
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(30000),
      })
      if (r.ok) {
        const d: any = await r.json()
        const t = d?.choices?.[0]?.message?.content
        if (t && t.trim()) { console.log('generateText: provider=openrouter'); return parseText(t) }
        errs.push('openrouter: empty text')
      } else {
        const body = (await r.text().catch(() => '')).slice(0, 400)
        errs.push(`openrouter HTTP ${r.status}: ${body}`)
        console.error('generateText: OpenRouter HTTP', r.status, body)
      }
    } catch (e) { errs.push('openrouter: ' + errText(e)); console.error('generateText: OpenRouter failed:', errText(e)) }
  } else {
    errs.push('openrouter: RobotKonten_OR_API not set')
  }

  // 5. Workers AI
  for (const model of WORKERS_TEXT_MODELS) {
    try {
      const res: any = await withTimeout(Promise.resolve(env.AI.run(model, {
        messages: [{ role: 'user', content: prompt }],
      })), 30000, `Workers AI ${model}`)
      const t = res?.response || res?.result?.response || res?.choices?.[0]?.message?.content
      if (t && String(t).trim()) {
        console.log(`generateText: provider=workers-ai model=${model}`)
        return parseText(String(t))
      }
      errs.push(`workers-ai ${model}: empty text`)
    } catch (e) {
      errs.push(`workers-ai ${model}: ${errText(e)}`)
      console.error(`generateText: Workers AI ${model} failed:`, errText(e))
    }
  }

  // fallback
  return {
    caption: 'Caption otomatis tidak tersedia saat ini. Silakan coba lagi.',
    hashtags: '#RobotKonten',
    alt_text: 'Gambar konten sosial media.',
    image_prompt: '',
    promo_headline: '',
    tips: '',
    errors: errs,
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
      // Some models put raw line breaks inside JSON strings; escape control chars and retry.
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
    }
  }
  // Broken or truncated JSON: recover each field separately.
  const caption = extractStringField(cleaned, 'caption')
  if (caption) {
    return {
      caption: cleanCaption(caption),
      hashtags: extractStringField(cleaned, 'hashtags') || '#RobotKonten',
      alt_text: extractStringField(cleaned, 'alt_text'),
      image_prompt: extractStringField(cleaned, 'image_prompt'),
      promo_headline: extractStringField(cleaned, 'promo_headline'),
      tips: extractStringField(cleaned, 'tips'),
    }
  }
  // fallback: treat whole text as caption
  return {
    caption: raw.trim(),
    hashtags: '#RobotKonten',
    alt_text: 'Gambar konten sosial media.',
    image_prompt: '',
    promo_headline: '',
    tips: '',
  }
}


export async function generateImageNvidia(prompt: string, env: any, errs: string[] = []): Promise<string> {
  const key = env?.RobotKonten_Nvidia_API
  if (!key) {
    const msg = 'nvidia-nim: RobotKonten_Nvidia_API not set'
    errs.push(msg)
    console.error('generateImageNvidia:', msg)
    return ''
  }

  const cleanB64 = (s: string): string => s.replace(/^data:[^,]+,/, '')

  const urlToB64 = async (url: string): Promise<string> => {
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) })
    if (!r.ok) throw new Error(`download HTTP ${r.status}`)
    const buf = await r.arrayBuffer()
    return b64encodeBytes(new Uint8Array(buf))
  }

  // Priority 1: OpenAI-compatible NVIDIA image generation API.
  try {
    const r = await fetch('https://ai.api.nvidia.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        model: 'black-forest-labs/flux-3-image-klein',
        prompt,
        response_format: 'b64_json',
        size: '1024x1024',
      }),
      signal: AbortSignal.timeout(90000),
    })
    if (!r.ok) {
      const b = (await r.text().catch(() => '')).slice(0, 400)
      throw new Error(`HTTP ${r.status}: ${b}`)
    }
    const d: any = await r.json()
    let b64 = ''
    const entry = d?.data?.[0]
    if (entry && typeof entry.b64_json === 'string' && entry.b64_json.length > 50) {
      b64 = entry.b64_json
    } else if (entry && typeof entry.url === 'string' && entry.url) {
      b64 = await urlToB64(entry.url)
    } else {
      const candidates = [d?.b64_json, d?.image, d?.base64, d?.data?.b64_json]
      for (const c of candidates) {
        if (typeof c === 'string' && c.length > 50) { b64 = c; break }
      }
    }
    if (b64 && b64.length > 100) {
      console.log('generateImageNvidia: provider=nvidia-nim flux-3-image-klein')
      return cleanB64(b64)
    }
    errs.push('nvidia-nim flux-3-image-klein: empty image')
  } catch (e) {
    const msg = `nvidia-nim flux-3-image-klein: ${errText(e)}`
    errs.push(msg)
    console.error('generateImageNvidia:', msg)
  }

  // Priority 2: GenAI endpoint (flux.1-dev, then stable-diffusion-3.5-large).
  const genaiModels = ['black-forest-labs/flux.1-dev', 'stabilityai/stable-diffusion-3.5-large']
  for (const model of genaiModels) {
    try {
      const r = await fetch(`https://ai.api.nvidia.com/v1/genai/${model}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ prompt, width: 1024, height: 1024, steps: 25, seed: 0 }),
        signal: AbortSignal.timeout(90000),
      })
      if (!r.ok) {
        const b = (await r.text().catch(() => '')).slice(0, 400)
        throw new Error(`HTTP ${r.status}: ${b}`)
      }
      const d: any = await r.json()
      let b64 = ''
      const candidates = [d?.image, d?.artifacts?.[0]?.base64, d?.data?.image, d?.data?.artifacts?.[0]?.base64, d?.b64_json, d?.base64]
      for (const c of candidates) {
        if (typeof c === 'string' && c.length > 50) { b64 = c; break }
      }
      if (b64 && b64.length > 100) {
        console.log(`generateImageNvidia: provider=nvidia-nim ${model}`)
        return cleanB64(b64)
      }
      errs.push(`nvidia-nim ${model}: empty image`)
    } catch (e) {
      const msg = `nvidia-nim ${model}: ${errText(e)}`
      errs.push(msg)
      console.error('generateImageNvidia:', msg)
    }
  }

  return ''
}
