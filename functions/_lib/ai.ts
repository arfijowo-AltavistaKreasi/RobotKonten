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

// Model IDs verified active as of December 2026. Old IDs (gemini-2.5-flash,
// llama-3.3-70b-versatile, @cf/meta/llama-3.1-8b-instruct) are retired.
const GEMINI_TEXT_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite']
const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
const WORKERS_TEXT_MODELS = ['@cf/qwen/qwen3.8-27b', '@cf/deepseek-ai/deepseek-v4.1-flash-1017']
// Image generation: 3-tier fallback handled in generateImage below.
// Layer 1 = Cloudflare Workers AI flux-1-schnell (steps: 4).
// Layer 2 = AI Horde (RobotKonten_Horde_AI). Layer 3 = Pollinations.ai.
const WORKERS_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell'

async function hordeImage(prompt: string, env: any): Promise<string> {
  const key = env.RobotKonten_Horde_AI || '0000000000'
  const startRes = await fetch('https://aihorde.net/api/v2/generate/async', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': key,
      'Client-Agent': 'robotkonten:1.0:cloudflare-worker',
    },
    body: JSON.stringify({
      prompt,
      params: { width: 1024, height: 1024, steps: 20, n: 1 },
      models: ['Flux.1-Schnell fp8', 'Deliberate', 'AlbedoBase XL (SDXL)'],
      r2: true,
    }),
    signal: AbortSignal.timeout(20000),
  })
  if (!startRes.ok) {
    const body = (await startRes.text().catch(() => '')).slice(0, 300)
    const ipBlocked = startRes.status === 403 && /timeoutip|ip.*timeout|abuse/i.test(body)
    const msg = ipBlocked
      ? `ai-horde: IP blocked by abuse prevention (TimeoutIP) - ${body}`
      : `horde start HTTP ${startRes.status}: ${body}`
    console.error('generateImage: AI Horde failed fast:', msg)
    throw new Error(msg)
  }
  const startData: any = await startRes.json()
  const id = startData?.id
  if (!id) throw new Error('horde: no generation id')

  const deadline = Date.now() + 28000
  let done = false
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000))
    const checkRes = await fetch(`https://aihorde.net/api/v2/generate/check/${id}`, {
      signal: AbortSignal.timeout(10000),
    })
    if (!checkRes.ok) {
      const b = (await checkRes.text().catch(() => '')).slice(0, 300)
      const ipBlocked = checkRes.status === 403 && /timeoutip|abuse/i.test(b)
      const msg = ipBlocked ? `ai-horde: IP blocked by abuse prevention (TimeoutIP) - ${b}` : `horde check HTTP ${checkRes.status}: ${b}`
      console.error('generateImage: AI Horde failed fast:', msg)
      throw new Error(msg)
    }
    const checkData: any = await checkRes.json()
    if (checkData?.faulted) throw new Error('horde: generation faulted')
    if (checkData?.done === true) { done = true; break }
  }
  if (!done) throw new Error('horde: timeout waiting for completion')

  const statusRes = await fetch(`https://aihorde.net/api/v2/generate/status/${id}`, {
    signal: AbortSignal.timeout(15000),
  })
  if (!statusRes.ok) {
    const b = (await statusRes.text().catch(() => '')).slice(0, 300)
    const ipBlocked = statusRes.status === 403 && /timeoutip|abuse/i.test(b)
    const msg = ipBlocked ? `ai-horde: IP blocked by abuse prevention (TimeoutIP) - ${b}` : `horde status HTTP ${statusRes.status}: ${b}`
    console.error('generateImage: AI Horde failed fast:', msg)
    throw new Error(msg)
  }
  const statusData: any = await statusRes.json()
  const img = statusData?.generations?.[0]?.img
  if (!img) throw new Error('horde: no image in status')
  if (typeof img === 'string' && /^https?:\/\//.test(img)) {
    const imgRes = await fetch(img, { signal: AbortSignal.timeout(20000) })
    if (!imgRes.ok) throw new Error(`horde image download HTTP ${imgRes.status}`)
    return b64encodeBytes(new Uint8Array(await imgRes.arrayBuffer()))
  }
  if (typeof img === 'string') {
    const m = img.match(/^data:[^;]+;base64,(.+)$/)
    return m ? m[1] : img
  }
  throw new Error('horde: unsupported image format')
}

async function pollinationsImage(prompt: string, env: any): Promise<string> {
  let url: string
  if (env.POLLINATIONS_API_KEY) {
    url = `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?model=flux&width=1024&height=1024&nologo=true`
  } else {
    url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=768&height=768&nologo=true`
  }
  const headers: any = {}
  if (env.POLLINATIONS_API_KEY) headers['Authorization'] = `Bearer ${env.POLLINATIONS_API_KEY}`
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) })
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).slice(0, 300)
    throw new Error(`pollinations HTTP ${res.status}: ${body}`)
  }
  return b64encodeBytes(new Uint8Array(await res.arrayBuffer()))
}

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

export interface ImageResult {
  image: string
  provider: string
}

export async function generateImage(prompt: string, env: any, errs: string[] = []): Promise<ImageResult> {
  // Layer 1: Cloudflare Workers AI flux-1-schnell (steps: 4).
  try {
    const res: any = await withTimeout(
      Promise.resolve(env.AI.run(WORKERS_IMAGE_MODEL, { prompt, steps: 4 })),
      45000,
      'Workers AI flux-1-schnell',
    )
    const b64 = res?.image || res?.result?.image || res?.response?.image || (await readStreamToB64(res))
    if (b64 && typeof b64 === 'string' && b64.length > 100) {
      console.log('generateImage: provider=cloudflare-flux-schnell')
      return { image: b64, provider: 'cloudflare-flux-schnell' }
    }
    errs.push('workers-ai-image flux-1-schnell: no image data')
    console.error('generateImage: Workers AI flux-1-schnell returned no image', JSON.stringify(res)?.slice(0, 500))
  } catch (e) {
    errs.push(`workers-ai-image flux-1-schnell: ${errText(e)}`)
    console.error('generateImage: Workers AI flux-1-schnell failed:', errText(e))
  }

  // Layer 2: AI Horde (RobotKonten_Horde_AI), opt-in via env.AI_HORDE_ENABLED.
  if (env.AI_HORDE_ENABLED && String(env.AI_HORDE_ENABLED).toLowerCase() !== 'false' && String(env.AI_HORDE_ENABLED) !== '0') {
    try {
      const b64 = await withTimeout(hordeImage(prompt, env), 32000, 'AI Horde')
      if (b64 && typeof b64 === 'string' && b64.length > 100) {
        console.log('generateImage: provider=ai-horde')
        return { image: b64, provider: 'ai-horde' }
      }
      errs.push('ai-horde: no image data')
    } catch (e) {
      errs.push(errText(e))
      console.error('generateImage: AI Horde failed:', errText(e))
    }
  } else {
    errs.push('ai-horde: skipped (AI_HORDE_ENABLED not set)')
  }

  // Layer 3: Pollinations.ai fallback.
  try {
    const b64 = await withTimeout(pollinationsImage(prompt, env), 35000, 'Pollinations')
    if (b64 && typeof b64 === 'string' && b64.length > 100) {
      console.log('generateImage: provider=pollinations-fallback')
      return { image: b64, provider: 'pollinations-fallback' }
    }
    errs.push('pollinations: no image data')
  } catch (e) {
    errs.push(`pollinations: ${errText(e)}`)
    console.error('generateImage: Pollinations failed:', errText(e))
  }

  console.error('generateImage: all providers failed')
  return { image: '', provider: 'none' }
}
