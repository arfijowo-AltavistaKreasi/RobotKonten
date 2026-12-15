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

export async function generateText(prompt: string, env: any): Promise<{ caption: string; hashtags: string; alt_text: string }> {
  // 1. Gemini
  if (env.API_KEY_GEMINI) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
        method: 'POST',
        headers: { 'x-goog-api-key': env.API_KEY_GEMINI, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      })
      if (r.ok) {
        const d: any = await r.json()
        const t = d?.candidates?.[0]?.content?.parts?.[0]?.text
        if (t) return parseText(t)
      }
    } catch {}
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
      })
      if (r.ok) {
        const d: any = await r.json()
        const t = d?.choices?.[0]?.message?.content
        if (t) return parseText(t)
      }
    } catch {}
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
      })
      if (r.ok) {
        const d: any = await r.json()
        const t = d?.choices?.[0]?.message?.content
        if (t) return parseText(t)
      }
    } catch {}
  }

  // 5. Workers AI
  try {
    const res: any = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
      messages: [{ role: 'user', content: prompt }],
    })
    const t = res?.response || res?.result?.response
    if (t) return parseText(t)
  } catch {}

  // fallback
  return {
    caption: 'Caption otomatis tidak tersedia saat ini. Silakan coba lagi.',
    hashtags: '#RobotKonten',
    alt_text: 'Gambar konten sosial media.',
  }
}

function parseText(raw: string): { caption: string; hashtags: string; alt_text: string } {
  const m = raw.match(/\{[\s\S]*\}/)
  let obj: any = null
  if (m) {
    try { obj = JSON.parse(m[0]) } catch {}
  }
  if (obj) {
    return {
      caption: String(obj.caption || '').trim(),
      hashtags: String(obj.hashtags || '').trim(),
      alt_text: String(obj.alt_text || '').trim(),
    }
  }
  // fallback: treat whole text as caption
  return { caption: raw.trim(), hashtags: '#RobotKonten', alt_text: 'Gambar konten sosial media.' }
}

export async function generateImage(prompt: string, ratio: string, env: any): Promise<string> {
  const { width, height } = dimsForRatio(ratio)

  // 1. Workers AI flux
  try {
    const res: any = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt,
      num_steps: 4,
    })
    const b64 = res?.image || res?.result?.image || res?.response?.image || await readStreamToB64(res)
    if (b64 && typeof b64 === 'string' && b64.length > 100) return b64
    console.error('generateImage: Workers AI flux returned no image', JSON.stringify(res).slice(0, 500))
  } catch (e) {
    console.error('generateImage: Workers AI flux failed', e)
  }

  // 2. NVIDIA NIM
  if (env.RobotKonten_Nvidia_API) {
    try {
      const r = await fetch('https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${env.RobotKonten_Nvidia_API}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({ prompt, width, height, steps: 4 }),
      })
      if (r.ok) {
        const d: any = await r.json()
        const b64 = d?.artifacts?.[0]?.base64 || d?.data?.[0]?.b64_json || d?.image
        if (b64) return b64
      } else {
        console.error('generateImage: NVIDIA NIM HTTP', r.status, await r.text().catch(() => ''))
      }
    } catch (e) {
      console.error('generateImage: NVIDIA NIM failed', e)
    }
  } else {
    console.error('generateImage: NVIDIA NIM skipped (RobotKonten_Nvidia_API not set)')
  }

  // 3. Gemini Imagen
  if (env.API_KEY_GEMINI) {
    try {
      const ar = ratio === '4:5' ? '3:4' : '1:1'
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict', {
        method: 'POST',
        headers: { 'x-goog-api-key': env.API_KEY_GEMINI, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: { sampleCount: 1, aspectRatio: ar },
        }),
      })
      if (r.ok) {
        const d: any = await r.json()
        const b64 = d?.predictions?.[0]?.bytesBase64Encoded
        if (b64) return b64
        console.error('generateImage: Gemini Imagen returned no bytes', JSON.stringify(d).slice(0, 500))
      } else {
        console.error('generateImage: Gemini Imagen HTTP', r.status, await r.text().catch(() => ''))
      }
    } catch (e) {
      console.error('generateImage: Gemini Imagen failed', e)
    }
  } else {
    console.error('generateImage: Gemini Imagen skipped (API_KEY_GEMINI not set)')
  }

  // 4. OpenRouter (best effort: no image) -> return empty
  return ''
}