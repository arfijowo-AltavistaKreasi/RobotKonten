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
const GEMINI_IMAGE_MODELS = ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image']
const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
const WORKERS_TEXT_MODELS = ['@cf/qwen/qwen3.8-27b', '@cf/deepseek-ai/deepseek-v4.1-flash-1017']
// FLUX.2 klein needs multipart input; flux-1-schnell is the lighter final fallback.
const WORKERS_IMAGE_MODELS = [
  '@cf/black-forest-labs/flux-2-klein-9b',
  '@cf/black-forest-labs/flux-2-klein-4b',
  '@cf/black-forest-labs/flux-1-schnell',
]

async function workersAiImage(model: string, prompt: string, width: number, height: number, env: any): Promise<any> {
  if (model.includes('flux-2-')) {
    const form = new FormData()
    form.append('prompt', prompt)
    form.append('width', String(width))
    form.append('height', String(height))
    form.append('guidance', '3.5')
    const formResponse = new Response(form)
    return env.AI.run(model, {
      multipart: {
        body: formResponse.body,
        contentType: formResponse.headers.get('content-type') || 'multipart/form-data',
      },
    })
  }
  return env.AI.run(model, { prompt, steps: 4 })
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

async function geminiImage(prompt: string, ratio: string, apiKey: string, errs: string[]): Promise<{ b64: string; model: string }> {
  const aspectRatio = ratio === '4:5' ? '4:5' : '1:1'
  for (const model of GEMINI_IMAGE_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
    const call = (generationConfig: any) => fetch(url, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(20000),
    })
    try {
      let r = await call({ responseModalities: ['IMAGE'], imageConfig: { aspectRatio } })
      if (!r.ok && r.status === 400) {
        const body = await r.text().catch(() => '')
        console.error(`generateImage: Gemini ${model} HTTP 400 with imageConfig, retrying without it:`, body.slice(0, 500))
        r = await call({ responseModalities: ['TEXT', 'IMAGE'] })
      }
      if (!r.ok) {
        const body = (await r.text().catch(() => '')).slice(0, 600)
        errs.push(`gemini-image ${model} HTTP ${r.status}: ${body}`)
        console.error(`generateImage: Gemini ${model} HTTP`, r.status, body)
        // Try the next Gemini image model when this model ID is missing or rate-limited.
        if (r.status === 404 || r.status === 429 || r.status === 503) continue
        return { b64: '', model: '' }
      }
      const d: any = await r.json()
      const parts: any[] = d?.candidates?.[0]?.content?.parts || []
      const imgPart = parts.find((p) => p?.inlineData?.data)
      const b64 = imgPart?.inlineData?.data
      if (b64 && typeof b64 === 'string' && b64.length > 100) return { b64, model }
      errs.push(`gemini-image ${model}: no image data in response`)
      console.error(`generateImage: Gemini ${model} returned no image data`, JSON.stringify(d).slice(0, 600))
      return { b64: '', model: '' }
    } catch (e) {
      errs.push(`gemini-image ${model}: ${errText(e)}`)
      console.error(`generateImage: Gemini ${model} failed:`, errText(e))
      return { b64: '', model: '' }
    }
  }
  return { b64: '', model: '' }
}

export async function generateImage(prompt: string, ratio: string, env: any, errs: string[] = []): Promise<string> {
  const { width, height } = dimsForRatio(ratio)

  // 1. PRIMARY: Gemini native image generation (studio-grade photorealistic output)
  if (env.API_KEY_GEMINI) {
    const { b64, model } = await geminiImage(prompt, ratio, env.API_KEY_GEMINI, errs)
    if (b64) {
      console.log(`generateImage: provider=gemini model=${model} ratio=${ratio || '1:1'}`)
      return b64
    }
    console.error('generateImage: provider=gemini failed, falling back to workers-ai')
  } else {
    errs.push('gemini-image: API_KEY_GEMINI not set')
    console.error('generateImage: provider=gemini skipped (API_KEY_GEMINI not set), using workers-ai')
  }

  // 2. FALLBACK: Workers AI. FLUX.2 klein (multipart) gives the best quality; flux-1-schnell is last.
  for (const model of WORKERS_IMAGE_MODELS) {
    try {
      const res: any = await withTimeout(Promise.resolve(workersAiImage(model, prompt, width, height, env)), 45000, `Workers AI ${model}`)
      const b64 = res?.image || res?.result?.image || res?.response?.image || await readStreamToB64(res)
      if (b64 && typeof b64 === 'string' && b64.length > 100) {
        console.log(`generateImage: provider=workers-ai model=${model}`)
        return b64
      }
      errs.push(`workers-ai-image ${model}: no image data`)
      console.error(`generateImage: Workers AI ${model} returned no image`, JSON.stringify(res)?.slice(0, 500))
    } catch (e) {
      errs.push(`workers-ai-image ${model}: ${errText(e)}`)
      console.error(`generateImage: Workers AI ${model} failed:`, errText(e))
    }
  }

  // 3. NVIDIA NIM (FLUX.1-dev endpoint; flux.1-schnell endpoint is EOL)
  if (env.RobotKonten_Nvidia_API) {
    try {
      const nv = ratio === '4:5' ? { width: 896, height: 1152 } : { width: 1024, height: 1024 }
      const r = await fetch('https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-dev', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${env.RobotKonten_Nvidia_API}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          prompt,
          width: nv.width,
          height: nv.height,
          mode: 'base',
          cfg_scale: 3.5,
          seed: 0,
          steps: 30,
        }),
      })
      if (r.ok) {
        const d: any = await r.json()
        const b64 = d?.artifacts?.[0]?.base64 || d?.data?.[0]?.b64_json || d?.image
        if (b64) { console.log('generateImage: provider=workers-ai-nvidia'); return b64 }
        errs.push('nvidia: no image data')
        console.error('generateImage: NVIDIA NIM returned no image', JSON.stringify(d).slice(0, 500))
      } else {
        const body = (await r.text().catch(() => '')).slice(0, 500)
        errs.push(`nvidia HTTP ${r.status}: ${body}`)
        console.error('generateImage: NVIDIA NIM HTTP', r.status, body)
      }
    } catch (e) {
      errs.push('nvidia: ' + errText(e))
      console.error('generateImage: NVIDIA NIM failed:', errText(e))
    }
  } else {
    errs.push('nvidia: RobotKonten_Nvidia_API not set')
  }

  console.error('generateImage: all providers failed')
  return ''
}
