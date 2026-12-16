import { useEffect, useRef, useState } from 'react'
import UpgradeModal from '../components/UpgradeModal'
import { isFreeUnlimited } from '../../shared/quota'

type Ratio = '1:1' | '4:5'
type BannerStyle = 'maroon' | 'white' | 'none'
type OverlayPos = 'top' | 'middle' | 'bottom'

interface GenResult {
  tier: string
  used: number
  limit: number
  remaining: number
  caption: string
  hashtags: string
  alt_text: string
  promo_headline?: string
  image_base64: string
  mime_type: string
}

function getUser() {
  try { return JSON.parse(localStorage.getItem('rk_user') || 'null') } catch { return null }
}
function getBrand() {
  try { return JSON.parse(localStorage.getItem('rk_brand') || 'null') } catch { return null }
}

function stripB64(s: string) { return s.replace(/^data:[^,]+,/, '') }

function b64ToDataUrl(b64: string): string {
  return `data:${b64.startsWith('/9j/') ? 'image/jpeg' : 'image/png'};base64,${b64}`
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (/^https?:/i.test(src)) img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = async () => {
      if (/^https:\/\//i.test(src)) {
        try {
          const res = await fetch(src, { mode: 'cors' })
          if (!res.ok) throw new Error('fetch failed')
          const blob = await res.blob()
          const url = URL.createObjectURL(blob)
          const img2 = new Image()
          img2.onload = () => resolve(img2)
          img2.onerror = () => reject(new Error('Gambar gagal dimuat'))
          img2.src = url
          return
        } catch {
          // fall through to reject
        }
      }
      reject(new Error('Gambar gagal dimuat'))
    }
    img.src = src
  })
}

function autoHeadline(topic: string): string {
  const clean = topic.replace(/\s+/g, ' ').trim().toUpperCase()
  if (clean.length <= 34) return clean
  const cut = clean.slice(0, 34)
  const sp = cut.lastIndexOf(' ')
  return `${(sp > 10 ? cut.slice(0, sp) : cut).trim()}…`
}

function contrastColor(bg: string): string {
  const hex = bg.replace('#', '')
  const r = parseInt(hex.slice(0, 2), 16) || 128
  const g = parseInt(hex.slice(2, 4), 16) || 0
  const b = parseInt(hex.slice(4, 6), 16) || 32
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.6 ? '#1E1B18' : '#FFFFFF'
}

function drawPromo(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  text: string,
  style: BannerStyle,
  pos: OverlayPos,
) {
  const clean = (text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean || style === 'none') return

  const maxW = canvas.width * 0.84
  const fontSize = Math.round(canvas.width * 0.056)
  const lineH = Math.round(fontSize * 1.2)
  ctx.save()
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`

  const words = clean.split(' ')
  const lines: string[] = []
  let line = ''
  let i = 0
  for (; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i]
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line)
      line = words[i]
      if (lines.length === 3) { i++; break }
    } else {
      line = test
    }
  }
  if (line && lines.length < 3) lines.push(line)
  if (i < words.length && lines.length) {
    let last = lines[lines.length - 1]
    while (ctx.measureText(`${last}…`).width > maxW && last.includes(' ')) {
      last = last.slice(0, last.lastIndexOf(' '))
    }
    lines[lines.length - 1] = `${last}…`
  }

  const padX = Math.round(fontSize * 0.8)
  const padY = Math.round(fontSize * 0.65)
  const bandW = Math.min(canvas.width * 0.92, maxW + padX * 2)
  const bandH = lines.length * lineH + padY * 2
  const x = (canvas.width - bandW) / 2
  let y: number
  if (pos === 'middle') y = (canvas.height - bandH) / 2
  else if (pos === 'bottom') y = canvas.height - bandH - Math.round(canvas.height * 0.12)
  else y = Math.round(canvas.height * 0.05)
  const r = Math.round(fontSize * 0.45)

  const isWhite = style === 'white'
  ctx.globalAlpha = isWhite ? 1 : 0.94
  ctx.fillStyle = isWhite ? 'rgba(255,255,255,0.95)' : '#800020'
  ctx.beginPath()
  if (typeof (ctx as any).roundRect === 'function') (ctx as any).roundRect(x, y, bandW, bandH, r)
  else ctx.rect(x, y, bandW, bandH)
  ctx.fill()
  if (isWhite) {
    ctx.strokeStyle = 'rgba(128,0,32,0.25)'
    ctx.lineWidth = Math.max(2, canvas.width * 0.003)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.fillStyle = isWhite ? '#1E1B18' : contrastColor('#800020')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, canvas.width / 2, y + padY + lineH * idx + lineH / 2)
  })
  ctx.restore()
}

function drawWatermark(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
  const text = 'Dibuat dengan RobotKonten'
  const fontSize = Math.max(12, Math.round(canvas.width * 0.028))
  ctx.save()
  ctx.font = `${fontSize}px system-ui, sans-serif`
  const metrics = ctx.measureText(text)
  const pad = fontSize * 0.6
  const x = (canvas.width - metrics.width) / 2
  const y = canvas.height - pad * 1.5
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillRect(x - pad, y - fontSize, metrics.width + pad * 2, fontSize + pad)
  ctx.fillStyle = 'rgba(128,0,32,0.9)'
  ctx.fillText(text, x, y)
  ctx.restore()
}

async function generateHordeImage(prompt: string, apiKey: string, onProgress?: (m: string) => void): Promise<string> {
  const key = apiKey || '0000000000'
  onProgress?.('Mengirim ke jaringan komunitas...')
  const startRes = await fetch('https://aihorde.net/api/v2/generate/async', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': key,
      'Client-Agent': 'robotkonten-pwa:1.0:web',
    },
    body: JSON.stringify({
      prompt,
      params: { width: 512, height: 512, steps: 14, n: 1 },
      r2: true,
    }),
  })
  if (!startRes.ok) {
    const body = await startRes.text().catch(() => '')
    throw new Error(`AI Horde gagal: ${startRes.status} ${body.slice(0, 200)}`)
  }
  const startData: any = await startRes.json()
  const id = startData?.id
  if (!id) throw new Error('AI Horde: tidak ada id')

  const deadline = Date.now() + 60000
  let done = false
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2500))
    const checkRes = await fetch(`https://aihorde.net/api/v2/generate/check/${id}`)
    if (!checkRes.ok) throw new Error(`AI Horde check gagal: ${checkRes.status}`)
    const checkData: any = await checkRes.json()
    if (checkData?.faulted) throw new Error('AI Horde: generasi gagal')
    if (typeof checkData?.wait_time !== 'undefined') {
      onProgress?.(`Menunggu antrean jaringan komunitas... estimasi ${checkData.wait_time}s`)
    } else {
      onProgress?.('Menunggu antrean jaringan komunitas...')
    }
    if (checkData?.done === true) { done = true; break }
  }
  if (!done) throw new Error('AI Horde timeout')

  const statusRes = await fetch(`https://aihorde.net/api/v2/generate/status/${id}`)
  if (!statusRes.ok) throw new Error(`AI Horde status gagal: ${statusRes.status}`)
  const statusData: any = await statusRes.json()
  const img = statusData?.generations?.[0]?.img
  if (!img) throw new Error('AI Horde: tidak ada gambar')
  if (typeof img === 'string' && /^https?:\/\//.test(img)) {
    return img
  }
  if (typeof img === 'string') {
    const m = img.match(/^data:[^;]+;base64,(.+)$/)
    if (m) return `data:image/png;base64,${m[1]}`
    return `data:image/png;base64,${img}`
  }
  throw new Error('AI Horde: format gambar tidak didukung')
}

async function generateClientImage(prompt: string, apiKey: string, onProgress?: (m: string) => void): Promise<{ src: string; provider: string }> {
  const key = apiKey || '0000000000'
  // 1. Puter.js (primary client-side photorealistic generator)
  onProgress?.('Memproses foto AI di browser (Puter.js)...')
  try {
    const puterFn = (window as any)?.puter?.ai?.txt2img
    if (typeof puterFn === 'function') {
      const puterImg: any = await puterFn(prompt)
      let src = ''
      if (typeof puterImg === 'string') src = puterImg
      else if (puterImg && typeof puterImg.src === 'string') src = puterImg.src
      else if (puterImg instanceof HTMLImageElement) src = puterImg.src
      if (src) {
        return { src, provider: 'puter-flux' }
      }
      throw new Error('Puter.js tidak mengembalikan gambar')
    } else {
      throw new Error('Puter.js tidak tersedia')
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Puter.js gagal'
    onProgress?.(`Puter.js gagal: ${msg}. Mencoba jaringan komunitas...`)
  }
  // 2. AI Horde (second backup)
  const src = await generateHordeImage(prompt, key, onProgress)
  if (!src) throw new Error('AI Horde tidak mengembalikan gambar')
  return { src, provider: 'ai-horde' }
}


export default function Buat() {
  const [topik, setTopik] = useState('')
  const [ratio, setRatio] = useState<Ratio>('1:1')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<GenResult | null>(null)
  const [finalMediaId, setFinalMediaId] = useState<number | null>(null)
  const [finalB64, setFinalB64] = useState<string>('')
  const [rawSrc, setRawSrc] = useState<string>('')
  const [progress, setProgress] = useState<string>('')
  const [imagePrompt, setImagePrompt] = useState<string>('')
  const [hordeApiKey, setHordeApiKey] = useState<string>('')
  const [imageFailed, setImageFailed] = useState<boolean>(false)
  const [headline, setHeadline] = useState('')
  const [bannerStyle, setBannerStyle] = useState<BannerStyle>('maroon')
  const [overlayPos, setOverlayPos] = useState<OverlayPos>('top')
  const [quota, setQuota] = useState<{ tier: string; used: number; limit: number; remaining: number; unlimited?: boolean } | null>(null)
  const [toast, setToast] = useState('')
  const [showUpgrade, setShowUpgrade] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const user = getUser()

  useEffect(() => {
    const uid = user?.id
    const url = uid ? `/api/quota?user_id=${uid}` : '/api/quota'
    fetch(url).then((r) => r.json()).then(setQuota).catch(() => {})
  }, [user?.id])

  const showToast = (m: string) => {
    setToast(m)
    setTimeout(() => setToast(''), 2500)
  }

  const compose = async (
    src: string,
    tier: string,
    brand: any,
    text: string,
    style: BannerStyle,
    pos: OverlayPos,
  ): Promise<string> => {
    const canvas = canvasRef.current
    if (!canvas || !src) return ''
    try {
      const img = await loadImage(src)
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      if (!ctx) return ''
      ctx.drawImage(img, 0, 0)
      if (style !== 'none') drawPromo(ctx, canvas, text, style, pos)

      const logoB64 = brand?.logo_base64
      if (logoB64) {
        try {
          const logo = await loadImage(`data:image/png;base64,${logoB64}`)
          const maxW = canvas.width * 0.18
          const maxH = canvas.height * 0.18
          const scale = Math.min(maxW / logo.width, maxH / logo.height)
          const w = logo.width * scale
          const h = logo.height * scale
          const pad = canvas.width * 0.03
          const x = canvas.width - w - pad
          const y = canvas.height - h - pad
          ctx.fillStyle = 'rgba(255,255,255,0.7)'
          ctx.fillRect(x - pad * 0.5, y - pad * 0.5, w + pad, h + pad)
          ctx.drawImage(logo, x, y, w, h)
        } catch {}
      }

      if (tier !== 'PRO') drawWatermark(ctx, canvas)
      let b64 = stripB64(canvas.toDataURL('image/jpeg', 0.85))
      if (b64.length > 1_400_000) {
        b64 = stripB64(canvas.toDataURL('image/jpeg', 0.72))
      }
      setFinalB64(b64)
      return b64
    } catch {
      return ''
    }
  }

  useEffect(() => {
    if (!rawSrc || !result) return
    let cancelled = false
    const timer = setTimeout(() => {
      compose(rawSrc, result.tier, getBrand(), headline, bannerStyle, overlayPos).then((b64) => {
        if (!cancelled && !b64) console.error('Gagal render ulang gambar')
      })
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [rawSrc, headline, bannerStyle, overlayPos, result])

  const generate = async () => {
    if (!topik.trim()) { setError('Topik wajib diisi'); return }
    setError('')
    setLoading(true)
    setResult(null)
    setFinalMediaId(null)
    setFinalB64('')
    setRawSrc('')
    setProgress('')
    try {
      const brand = getBrand()
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topik, ratio, user_id: user?.id, brand }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal generate')

      let imageSrc = ''
      let provider = data.provider || 'nvidia-nim'

      const clientPrompt = data.imagePrompt || `Photorealistic commercial food photography of: ${topik}`
      setImagePrompt(clientPrompt)
      setHordeApiKey(data.hordeApiKey || '')
      setImageFailed(false)

      const needClientImage = data.fallbackToClientHorde || !data.image_base64
      if (needClientImage) {
        setProgress('Server utama tidak mengembalikan foto, memproses di browser...')
        try {
          const r = await generateClientImage(clientPrompt, data.hordeApiKey || '', (m) => setProgress(m))
          imageSrc = r.src
          provider = r.provider
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Semua penyedia foto AI gagal'
          // Keep caption available; store result without image.
          const resultData = { ...data, image_base64: '', provider: 'none', imagePrompt: clientPrompt }
          setResult(resultData as any)
          setImageFailed(true)
          setProgress('')
          setError(`Foto AI gagal dibuat: ${msg}. Caption tetap tersedia. Coba lagi.`)
          setLoading(false)
          return
        }
      } else {
        imageSrc = data.image_base64 ? b64ToDataUrl(data.image_base64) : ''
      }

      if (!imageSrc) {
        const resultData = { ...data, image_base64: '', provider: 'none', imagePrompt: clientPrompt }
        setResult(resultData as any)
        setImageFailed(true)
        setProgress('')
        setError('Foto AI gagal dibuat: tidak ada gambar. Caption tetap tersedia. Coba lagi.')
        setLoading(false)
        return
      }

      const resultData = { ...data, image_base64: imageSrc.startsWith('data:') ? imageSrc.replace(/^data:[^,]+,/, '') : '', provider }
      setResult(resultData as any)
      setRawSrc(imageSrc)

      const hl = (data.promo_headline || autoHeadline(topik)).slice(0, 48)
      setHeadline(hl)
      setBannerStyle('maroon')
      setOverlayPos('top')

      let final = await compose(imageSrc, data.tier, brand, hl, 'maroon', 'top')
      if (!final) {
        setError('Gagal render gambar. Coba lagi.')
        setImageFailed(true)
        setProgress('')
        setLoading(false)
        return
      }

      // upload final
      const up = await fetch('/api/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, mime_type: 'image/jpeg', data_base64: final }),
      })
      const upd = await up.json()
      if (!up.ok) throw new Error(upd.error || 'Upload gagal')
      const mid = upd.media_id
      setFinalMediaId(mid)

      // save content
      await fetch('/api/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user?.id,
          topik,
          image_media_id: mid,
          caption: data.caption,
          hashtags: data.hashtags,
          alt_text: data.alt_text,
          status: 'draft',
        }),
      })

      const uid = user?.id
      const qurl = uid ? `/api/quota?user_id=${uid}` : '/api/quota'
      fetch(qurl).then((r) => r.json()).then(setQuota).catch(() => {})
      setProgress('')
    } catch (e) {
      setProgress('')
      setError(e instanceof Error ? e.message : 'Gagal')
    } finally {
      setLoading(false)
    }
  }

  const retryGenerateImage = async () => {
    if (!imagePrompt) { generate(); return }
    setError('')
    setImageFailed(false)
    setLoading(true)
    setProgress('')
    try {
      const brand = getBrand()
      const tier = result?.tier || 'FREE'
      const hl = (headline || (result?.promo_headline || autoHeadline(topik))).slice(0, 48)
      if (!headline) setHeadline(hl)
      setProgress('Memproses ulang foto AI...')
      const r = await generateClientImage(imagePrompt, hordeApiKey, (m) => setProgress(m))
      const src = r.src
      setRawSrc(src)
      let final = await compose(src, tier, brand, hl, bannerStyle, overlayPos)
      if (!final) throw new Error('Gagal render gambar')

      const up = await fetch('/api/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, mime_type: 'image/jpeg', data_base64: final }),
      })
      const upd = await up.json()
      if (!up.ok) throw new Error(upd.error || 'Upload gagal')
      const mid = upd.media_id
      setFinalMediaId(mid)

      await fetch('/api/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user?.id,
          topik,
          image_media_id: mid,
          caption: result?.caption,
          hashtags: result?.hashtags,
          alt_text: result?.alt_text,
          status: 'draft',
        }),
      })
      setProgress('')
    } catch (e) {
      setProgress('')
      setImageFailed(true)
      setError(e instanceof Error ? e.message : 'Gagal')
    } finally {
      setLoading(false)
    }
  }

  const downloadFoto = () => {
    if (!finalB64) return
    const a = document.createElement('a')
    a.href = `data:image/jpeg;base64,${finalB64}`
    a.download = `robotkonten-${Date.now()}.jpg`
    a.click()
  }

  const copyCaption = async () => {
    if (!result) return
    await navigator.clipboard.writeText(`${result.caption}\n\n${result.hashtags}`)
    showToast('Caption tersalin!')
  }

  const copyAlt = async () => {
    if (!result) return
    await navigator.clipboard.writeText(result.alt_text)
    showToast('ALT Text tersalin!')
  }

  const postingSekarang = async () => {
    if (!result) return
    const text = `${result.caption}\n\n${result.hashtags}`
    await navigator.clipboard.writeText(text).catch(() => {})
    showToast('Caption tersalin! Tinggal tempel di sosmed')
    try {
      if (finalB64 && navigator.share) {
        const blob = await (await fetch(`data:image/jpeg;base64,${finalB64}`)).blob()
        const file = new File([blob], 'robotkonten.jpg', { type: 'image/jpeg' })
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], text })
          return
        }
      }
      if (navigator.share) {
        await navigator.share({ text })
      }
    } catch {}
  }

  const [freeUnlimitedNow] = useState(() => isFreeUnlimited())
  const quotaUnlimited = quota?.unlimited === true || (quota?.tier !== 'PRO' && freeUnlimitedNow)
  const quotaExhausted = quota && !quotaUnlimited && quota.remaining <= 0

  return (
    <div className="max-w-md mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-[#1E1B18] mb-1">Buat Konten</h1>
      <p className="text-xs text-stone-500 mb-4">Racik foto + caption + ALT text dalam 30 detik.</p>

      {quota && (
        <div className="mb-3 text-xs bg-white rounded-2xl border border-stone-200 p-3 flex justify-between">
          <span className="text-stone-600">{quotaUnlimited ? 'Kuota Hari Ini' : 'Sisa Kuota Hari Ini'}</span>
          {quotaUnlimited ? (
            <span className="font-semibold text-[#800020]">Unlimited s/d 20 Des 2026</span>
          ) : (
            <span className="font-semibold text-[#800020]">{quota.remaining} / {quota.limit} Konten</span>
          )}
        </div>
      )}

      {quotaUnlimited && (
        <p className="text-[11px] text-stone-500 -mt-1 mb-3">
          Gratis unlimited aktif sampai 20 Desember 2026 (WIB). Mulai 21 Desember 2026 kembali ke 3 konten/hari.
        </p>
      )}

      {quotaExhausted ? (
        <div className="bg-gradient-to-br from-[#5A0016] to-[#9B1134] text-white rounded-2xl p-4 mb-4">
          <div className="font-bold">Kuota hari ini habis</div>
          <p className="text-xs mt-1 opacity-95">Upgrade ke Tier PRO untuk 250 konten/bulan + Jadwal Otomatis 30 Hari.</p>
          <button onClick={() => setShowUpgrade(true)} className="inline-block mt-2 bg-white text-[#800020] text-xs font-semibold px-3 py-1.5 rounded-xl">Upgrade PRO</button>
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-stone-700">Topik / Ide Konten Hari Ini</label>
            <input value={topik} onChange={(e) => setTopik(e.target.value)}
              placeholder="Promo Kopi Susu Gula Aren beli 2 gratis 1"
              className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
          </div>
          <div>
            <label className="text-xs font-medium text-stone-700">Rasio Gambar</label>
            <select value={ratio} onChange={(e) => setRatio(e.target.value as Ratio)}
              className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]">
              <option value="1:1">1:1 Square Feed</option>
              <option value="4:5">4:5 Portrait IG</option>
            </select>
          </div>
          <button onClick={generate} disabled={loading}
            className="w-full bg-[#800020] text-white font-semibold py-3 rounded-2xl hover:bg-[#5A0016] transition disabled:opacity-60">
            {loading ? 'Meracik...' : 'Racik Konten Sekarang ✨'}
          </button>
        </div>
      )}

      {progress && <div className="mt-3 text-xs text-center text-stone-600">{progress}</div>}
      {error && <div className="mt-3 text-xs text-center text-red-600">{error}</div>}
      {imageFailed && (
        <div className="mt-2 text-center">
          <button onClick={retryGenerateImage} disabled={loading}
            className="bg-[#800020] text-white text-xs font-semibold px-4 py-2 rounded-xl hover:bg-[#5A0016] transition disabled:opacity-60">
            Coba Lagi
          </button>
        </div>
      )}

      {result && (
        <div className="mt-6 space-y-3">
          {finalB64 ? (
            <img src={`data:image/jpeg;base64,${finalB64}`} alt={result.alt_text}
              className="w-full rounded-2xl border border-stone-200" />
          ) : finalMediaId ? (
            <img src={`/api/media/${finalMediaId}`} alt={result.alt_text}
              className="w-full rounded-2xl border border-stone-200" />
          ) : null}

          {rawSrc && (
            <div className="bg-white rounded-2xl border border-stone-200 p-3 space-y-2">
              <div className="text-xs font-medium text-stone-700">Teks Promo di Gambar</div>
              <input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={48}
                placeholder="Contoh: JUMAT BERKAH • KOPI 12RB"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-[#800020]" />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-stone-500">Posisi</label>
                  <select value={overlayPos} onChange={(e) => setOverlayPos(e.target.value as OverlayPos)}
                    className="w-full mt-1 px-2 py-2 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-[#800020]">
                    <option value="top">Atas</option>
                    <option value="middle">Tengah</option>
                    <option value="bottom">Bawah</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-stone-500">Gaya Banner</label>
                  <select value={bannerStyle} onChange={(e) => setBannerStyle(e.target.value as BannerStyle)}
                    className="w-full mt-1 px-2 py-2 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-[#800020]">
                    <option value="maroon">Badge Maroon</option>
                    <option value="white">Putih Minimalis</option>
                    <option value="none">Tanpa Teks / Foto Bersih</option>
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-stone-400">Teks ditulis rapi di gambar. Preview berubah langsung. Kosongkan teks untuk foto bersih.</p>
            </div>
          )}

          <div className="bg-white rounded-2xl p-4 border border-stone-200 space-y-2">
            <div className="text-xs font-medium text-stone-500">Caption</div>
            <p className="text-sm text-[#1E1B18] whitespace-pre-wrap">{result.caption}</p>
            <div className="text-xs font-medium text-stone-500 mt-2">Hashtag</div>
            <p className="text-xs text-[#800020]">{result.hashtags}</p>
            <div className="text-xs font-medium text-stone-500 mt-2">ALT Text</div>
            <p className="text-xs text-stone-600">{result.alt_text}</p>
          </div>

          <button onClick={postingSekarang}
            className="w-full bg-[#800020] text-white font-semibold py-3 rounded-2xl hover:bg-[#5A0016] transition">
            Posting Sekarang 📤
          </button>
          <div className="grid grid-cols-3 gap-2">
            <button onClick={downloadFoto} className="border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Download Foto</button>
            <button onClick={copyCaption} className="border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin Caption</button>
            <button onClick={copyAlt} className="border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin ALT Text</button>
          </div>
        </div>
      )}

      <UpgradeModal open={showUpgrade} onClose={() => setShowUpgrade(false)} />
      <canvas ref={canvasRef} className="hidden" />
      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 bg-[#1E1B18] text-white text-xs px-4 py-2 rounded-xl shadow-lg z-50">
          {toast}
        </div>
      )}
    </div>
  )
}
