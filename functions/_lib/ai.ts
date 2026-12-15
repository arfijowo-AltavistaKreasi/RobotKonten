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
    // maybe ArrayBuffer/Uint8Array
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

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout after ${ms}ms`)), ms)
    p.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e) },
    )
  })
}

export async function generateText(prompt: string, env: any): Promise<TextResult> {
  const errs: string[] = []
  // 1. Gemini
  if (env.API_KEY_GEMINI) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
        method: 'POST',
        headers: { 'x-goog-api-key': env.API_KEY_GEMINI, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.8 },
        }),
        signal: AbortSignal.timeout(40000),
      })
      if (r.ok) {
        const d: any = await r.json()
        const t = d?.candidates?.[0]?.content?.parts?.[0]?.text
        if (t) { console.log('generateText: provider=gemini'); return parseText(t) }
      } else {
        const body = (await r.text().catch(() => '')).slice(0, 400)
        errs.push('gemini HTTP ' + r.status + ': ' + body)
        console.error('generateText: Gemini HTTP', r.status, body)
      }
    } catch (e) { errs.push('gemini: ' + errText(e)); console.error('generateText: Gemini failed:', errText(e)) }
  }

  // 2 & 3. Groq (rotasi 2 key)
  const groqKeys = [env.RobotKonten_Groq_API_1, env.RobotKonten_Groq_API_2].filter(Boolean) as string[]
  for (const key of groqKeys) {
    try {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
        }),
        signal: AbortSignal.timeout(25000),
      })
      if (r.ok) {
        const d: any = await r.json()
        const t = d?.choices?.[0]?.message?.content
        if (t) { console.log('generateText: provider=groq'); return parseText(t) }
      } else {
        const body = (await r.text().catch(() => '')).slice(0, 400)
        errs.push('groq HTTP ' + r.status + ': ' + body)
        console.error('generateText: Groq HTTP', r.status, body)
      }
    } catch (e) { errs.push('groq: ' + errText(e)); console.error('generateText: Groq failed:', errText(e)) }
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
        signal: AbortSignal.timeout(25000),
      })
      if (r.ok) {
        const d: any = await r.json()
        const t = d?.choices?.[0]?.message?.content
        if (t) { console.log('generateText: provider=openrouter'); return parseText(t) }
      } else {
        const body = (await r.text().catch(() => '')).slice(0, 400)
        errs.push('openrouter HTTP ' + r.status + ': ' + body)
        console.error('generateText: OpenRouter HTTP', r.status, body)
      }
    } catch (e) { errs.push('openrouter: ' + errText(e)); console.error('generateText: OpenRouter failed:', errText(e)) }
  }

  // 5. Workers AI
  try {
    const res: any = await withTimeout(Promise.resolve(env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
      messages: [{ role: 'user', content: prompt }],
    })), 25000, 'Workers AI text')
    const t = res?.response || res?.result?.response
    if (t) { console.log('generateText: provider=workers-ai'); return parseText(t) }
  } catch (e) { errs.push('workers-ai: ' + errText(e)); console.error('generateText: Workers AI failed:', errText(e)) }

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

function parseText(raw: string): TextResult {
  const m = raw.match(/\{[\s\S]*\}/)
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
  if (obj) {
    return {
      caption: String(obj.caption || '').trim(),
      hashtags: String(obj.hashtags || '').trim(),
      alt_text: String(obj.alt_text || '').trim(),
      image_prompt: String(obj.image_prompt || '').trim(),
      promo_headline: String(obj.promo_headline || '').trim(),
      tips: String(obj.tips || '').trim(),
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

function errText(e: unknown): string {
  if (e instanceof Error) return e.message || String(e)
  return String(e)
}

async function geminiImage(prompt: string, ratio: string, apiKey: string): Promise<string> {
  const aspectRatio = ratio === '4:5' ? '4:5' : '1:1'
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent'
  const call = (generationConfig: any) => fetch(url, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig,
    }),
    signal: AbortSignal.timeout(20000),
  })
  let r = await call({ responseModalities: ['IMAGE'], imageConfig: { aspectRatio } })
  // Gemini image normally finishes in ~5-10s; the 20s abort leaves margin before the flux fallback.
  if (!r.ok && r.status === 400) {
    const body = await r.text().catch(() => '')
    console.error('generateImage: Gemini image HTTP 400 with imageConfig, retrying without it:', body.slice(0, 500))
    r = await call({ responseModalities: ['TEXT', 'IMAGE'] })
  }
  if (!r.ok) {
    const body = await r.text().catch(() => '')
    console.error('generateImage: Gemini image HTTP', r.status, body.slice(0, 800))
    return ''
  }
  const d: any = await r.json()
  const parts: any[] = d?.candidates?.[0]?.content?.parts || []
  const imgPart = parts.find((p) => p?.inlineData?.data)
  const b64 = imgPart?.inlineData?.data
  if (b64 && typeof b64 === 'string' && b64.length > 100) return b64
  console.error('generateImage: Gemini image returned no image data', JSON.stringify(d).slice(0, 800))
  return ''
}

export async function generateImage(prompt: string, ratio: string, env: any): Promise<string> {
  const { width, height } = dimsForRatio(ratio)

  // 1. PRIMARY: Gemini native image generation (studio-grade photorealistic output)
  if (env.API_KEY_GEMINI) {
    try {
      const b64 = await geminiImage(prompt, ratio, env.API_KEY_GEMINI)
      if (b64) {
        console.log('generateImage: provider=gemini ratio=' + (ratio || '1:1'))
        return b64
      }
      console.error('generateImage: provider=gemini failed (no image), falling back to workers-ai')
    } catch (e) {
      console.error('generateImage: provider=gemini error:', errText(e), '- falling back to workers-ai')
    }
  } else {
    console.error('generateImage: provider=gemini skipped (API_KEY_GEMINI not set), using workers-ai')
  }

  // 2. FALLBACK: Workers AI flux (only { prompt, steps } is accepted by flux-1-schnell)
  try {
    const res: any = await withTimeout(Promise.resolve(env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt,
      steps: 4,
    })), 30000, 'Workers AI flux')
    const b64 = res?.image || res?.result?.image || res?.response?.image || await readStreamToB64(res)
    if (b64 && typeof b64 === 'string' && b64.length > 100) {
      console.log('generateImage: provider=workers-ai model=flux-1-schnell')
      return b64
    }
    console.error('generateImage: Workers AI flux returned no image', JSON.stringify(res).slice(0, 500))
  } catch (e) {
    console.error('generateImage: Workers AI flux failed:', errText(e))
  }

  // 2b. Workers AI fallback: Stable Diffusion XL base (returns a ReadableStream)
  try {
    const res: any = await withTimeout(Promise.resolve(env.AI.run('@cf/stabilityai/stable-diffusion-xl-base-1.0', {
      prompt,
      negative_prompt: 'text, letters, words, numbers, typography, watermark, logo, brand name, fake label, signage, caption, poster text',
      width,
      height,
      num_steps: 20,
      guidance: 7.5,
    })), 30000, 'Workers AI SDXL')
    const b64 = res?.image || res?.result?.image || await readStreamToB64(res)
    if (b64 && typeof b64 === 'string' && b64.length > 100) return b64
    console.error('generateImage: Workers AI SDXL returned no image', JSON.stringify(res).slice(0, 500))
  } catch (e) {
    console.error('generateImage: Workers AI SDXL failed:', errText(e))
  }

  // 2. NVIDIA NIM (FLUX.1-dev endpoint; flux.1-schnell endpoint is EOL)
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
        console.error('generateImage: NVIDIA NIM returned no image', JSON.stringify(d).slice(0, 500))
      } else {
        console.error('generateImage: NVIDIA NIM HTTP', r.status, await r.text().catch(() => ''))
      }
    } catch (e) {
      console.error('generateImage: NVIDIA NIM failed:', errText(e))
    }
  } else {
    console.error('generateImage: NVIDIA NIM skipped (RobotKonten_Nvidia_API not set)')
  }

  // 4. no provider succeeded
  console.error('generateImage: all providers failed')
  return ''
}