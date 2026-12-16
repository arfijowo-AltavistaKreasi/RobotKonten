import { useEffect, useRef, useState } from 'react'
import UpgradeModal from '../components/UpgradeModal'
import { isFreeUnlimited } from '../../shared/quota'

type Ratio = '1:1' | '4:5'
type BannerStyle = 'maroon' | 'white' | 'none'
type OverlayPos = 'top' | 'middle' | 'bottom'
type ResultTab = 'facebook' | 'instagram' | 'tiktok' | 'threads' | 'whatsapp' | 'reels'

interface PlatformCap { caption: string; jumlah_karakter: number }
interface GenResult {
  tier: string
  used: number
  limit: number
  remaining: number
  caption: string
  hashtags: string
  alt_text: string
  wa_broadcast: string
  reels_script: string
  promo_headline?: string
  promo_headlines?: string[]
  tips?: string
  strategi_singkat?: string
  facebook?: PlatformCap
  instagram?: PlatformCap
  tiktok?: PlatformCap
  threads?: { posts: string[] }
}

function getUser() {
  try { return JSON.parse(localStorage.getItem('rk_user') || 'null') } catch { return null }
}
function getBrand() {
  try { return JSON.parse(localStorage.getItem('rk_brand') || 'null') } catch { return null }
}

function stripB64(s: string) { return s.replace(/^data:[^,]+,/, '') }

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
          // fall through
        }
      }
      reject(new Error('Gambar gagal dimuat'))
    }
    img.src = src
  })
}

async function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const maxDim = 800
        let w = img.width
        let h = img.height
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h)
          w = Math.round(w * scale)
          h = Math.round(h * scale)
        }
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) { reject(new Error('Canvas tidak tersedia')); return }
        ctx.drawImage(img, 0, 0, w, h)
        let quality = 0.8
        let dataUrl = canvas.toDataURL('image/jpeg', quality)
        // reduce quality until under ~200KB base64
        while (stripB64(dataUrl).length > 200000 && quality > 0.4) {
          quality -= 0.1
          dataUrl = canvas.toDataURL('image/jpeg', quality)
        }
        resolve(stripB64(dataUrl))
      }
      img.onerror = () => reject(new Error('Gagal memuat gambar'))
      img.src = reader.result as string
    }
    reader.onerror = () => reject(new Error('Gagal membaca file'))
    reader.readAsDataURL(file)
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

const TEMPLATES = [
  { id: 'kuliner', label: 'Kuliner', text: 'Promo [nama menu] [diskon/paket] hari ini di [nama kedai]' },
  { id: 'fashion', label: 'Fashion', text: 'Koleksi [nama produk] baru tiba, [warna/model] dengan harga [harga]' },
  { id: 'jasa', label: 'Jasa', text: 'Layanan [nama jasa] untuk [target], hasil [manfaat] dengan harga mulai [harga]' },
  { id: 'umum', label: 'Umum', text: 'Promo [nama produk/layanan] spesial [event] untuk [target audiens]' },
]

function lintResult(r: GenResult, hc: number): string[] {
  const w: string[] = []
  const fb = r.facebook?.caption || ''
  const ig = r.instagram?.caption || r.caption || ''
  const tk = r.tiktok?.caption || ''
  const th = r.threads?.posts || []
  if (fb && (fb.length < 300 || fb.length > 800)) w.push(`Facebook: panjang ${fb.length} karakter (target 300-800).`)
  if (ig && (ig.length < 400 || ig.length > 1000)) w.push(`Instagram: panjang ${ig.length} karakter (target 400-1000).`)
  if (tk && (tk.length < 150 || tk.length > 300)) w.push(`TikTok: panjang ${tk.length} karakter (target 150-300).`)
  th.forEach((p, i) => { if (p.length > 450) w.push(`Threads post ${i + 1}: ${p.length} karakter (maks 450).`) })
  const igTags = (ig.match(/#[\w\u00C0-\u024F]+/g) || []).length
  const tkTags = (tk.match(/#[\w\u00C0-\u024F]+/g) || []).length
  if (ig && igTags !== hc) w.push(`Instagram: ${igTags} hashtag (target ${hc}).`)
  if (tk && tkTags !== hc && tkTags > 0) w.push(`TikTok: ${tkTags} hashtag (target ${hc}).`)
  const ctaWords = /hubungi|pesan|order|klik|chat|wa|beli|cek|kunjungi|daftar/i
  if (ig && !ctaWords.test(ig)) w.push('Instagram: CTA tidak terdeteksi.')
  if (fb && !ctaWords.test(fb)) w.push('Facebook: CTA tidak terdeteksi.')
  return w
}

export default function Buat() {
  const [topik, setTopik] = useState('')
  const [ratio, setRatio] = useState<Ratio>('1:1')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<GenResult | null>(null)
  const [finalB64, setFinalB64] = useState<string>('')
  const [rawSrc, setRawSrc] = useState<string>('')
  const [progress, setProgress] = useState<string>('')
  const [productImage, setProductImage] = useState<string>('')
  const [productPreview, setProductPreview] = useState<string>('')
  const [audioB64, setAudioB64] = useState<string>('')
  const [recording, setRecording] = useState(false)
  const [activeTab, setActiveTab] = useState<ResultTab>('instagram')
  const [hashtagCount, setHashtagCount] = useState(5)
  const [template, setTemplate] = useState('')
  const [promoHeadlines, setPromoHeadlines] = useState<string[]>([])
  const [headline, setHeadline] = useState('')
  const [bannerStyle, setBannerStyle] = useState<BannerStyle>('maroon')
  const [overlayPos, setOverlayPos] = useState<OverlayPos>('top')
  const [quota, setQuota] = useState<{ tier: string; used: number; limit: number; remaining: number; unlimited?: boolean } | null>(null)
  const [toast, setToast] = useState('')
  const [showUpgrade, setShowUpgrade] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])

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

  const onProductImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const b64 = await compressImage(f)
      setProductImage(b64)
      setProductPreview(`data:image/jpeg;base64,${b64}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses foto')
    }
  }

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      audioChunksRef.current = []
      mr.ondataavailable = (ev) => { if (ev.data.size > 0) audioChunksRef.current.push(ev.data) }
      mr.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || 'audio/webm' })
        const reader = new FileReader()
        reader.onloadend = () => {
          const res = reader.result as string
          setAudioB64(stripB64(res))
        }
        reader.readAsDataURL(blob)
        stream.getTracks().forEach((t) => t.stop())
      }
      mediaRecorderRef.current = mr
      mr.start()
      setRecording(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal merekam audio')
    }
  }

  const stopRecording = () => {
    const mr = mediaRecorderRef.current
    if (mr && mr.state !== 'inactive') mr.stop()
    setRecording(false)
  }

  const generate = async () => {
    if (!topik.trim() && !productImage && !audioB64) { setError('Topik/foto/suara wajib diisi'); return }
    setError('')
    setLoading(true)
    setResult(null)
    setFinalB64('')
    setRawSrc('')
    setProgress('')
    try {
      const brand = getBrand()
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topik: topik.trim(),
          ratio,
          user_id: user?.id,
          brand,
          image: productImage || undefined,
          imageMime: 'image/jpeg',
          audio: audioB64 || undefined,
          audioMime: 'audio/webm',
          hashtagCount,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal generate')

      const resultData: GenResult = {
        tier: data.tier,
        used: data.used,
        limit: data.limit,
        remaining: data.remaining,
        caption: data.caption || '',
        hashtags: data.hashtags || '',
        alt_text: data.alt_text || '',
        wa_broadcast: data.wa_broadcast || '',
        reels_script: data.reels_script || '',
        promo_headline: data.promo_headline,
        promo_headlines: data.promo_headlines,
        tips: data.tips,
        strategi_singkat: data.strategi_singkat,
        facebook: data.facebook,
        instagram: data.instagram,
        tiktok: data.tiktok,
        threads: data.threads,
      }
      setResult(resultData)
      setPromoHeadlines(data.promo_headlines || (data.promo_headline ? [data.promo_headline] : []))
      if (data.promo_headline) setHeadline(data.promo_headline)

      // use product image as the photo for compose; fallback to none
      let mediaId: number | null = null
      const src = productPreview || ''
      if (src) {
        setRawSrc(src)
        const hl = (data.promo_headline || autoHeadline(topik || 'Promo')).slice(0, 48)
        setHeadline(hl)
        setBannerStyle('maroon')
        setOverlayPos('top')
        const finalRendered = await compose(src, data.tier, brand, hl, 'maroon', 'top')
        if (finalRendered) {
          const up = await fetch('/api/media', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: user?.id, mime_type: 'image/jpeg', data_base64: finalRendered }),
          })
          const upd = await up.json()
          if (up.ok) { mediaId = upd.media_id }
        }
      }

      await fetch('/api/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user?.id,
          topik: topik || 'Foto produk',
          image_media_id: mediaId,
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

  const copyText = async (t: string) => {
    await navigator.clipboard.writeText(t)
    showToast('Tersalin!')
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
      if (navigator.share) await navigator.share({ text })
    } catch {}
  }

  const [freeUnlimitedNow] = useState(() => isFreeUnlimited())
  const quotaUnlimited = quota?.unlimited === true || (quota?.tier !== 'PRO' && freeUnlimitedNow)
  const quotaExhausted = quota && !quotaUnlimited && quota.remaining <= 0

  return (
    <div className="max-w-lg mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-[#1E1B18] mb-1">Buat Konten</h1>
      <p className="text-sm text-stone-500 mb-4">Racik foto + caption + ALT text dalam 30 detik.</p>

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
            <label className="text-xs font-medium text-stone-700">Topik / Ide Konten</label>
            <input value={topik} onChange={(e) => setTopik(e.target.value)}
              placeholder="Promo Kopi Susu Gula Aren beli 2 gratis 1"
              className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
          </div>
          <div>
            <label className="text-xs font-medium text-stone-700">Template Bidang Usaha</label>
            <select value={template} onChange={(e) => {
              const t = TEMPLATES.find((x) => x.id === e.target.value)
              setTemplate(e.target.value)
              if (t) setTopik(t.text)
            }}
              className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]">
              <option value="">Pilih template (opsional)</option>
              {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-stone-700">Jumlah Hashtag</label>
            <input type="number" min={1} max={10} value={hashtagCount}
              onChange={(e) => setHashtagCount(Math.min(10, Math.max(1, Number(e.target.value) || 5)))}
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

          <div>
            <label className="text-xs font-medium text-stone-700">Foto Produk (opsional)</label>
            <input type="file" accept="image/*" onChange={onProductImage} className="w-full mt-1 text-sm" />
            {productPreview && (
              <img src={productPreview} alt="produk" className="w-24 h-24 object-cover mt-2 rounded-xl border" />
            )}
          </div>

          <div className="flex gap-2">
            <button
              onClick={recording ? stopRecording : startRecording}
              className={`flex-1 border text-xs font-semibold py-2 rounded-xl ${recording ? 'bg-red-50 border-red-300 text-red-600' : 'border-stone-300 text-stone-700'}`}
            >
              {recording ? '⏹ Stop Rekam' : '🎤 Rekam Ide Suara'}
            </button>
            {audioB64 && <span className="text-xs text-green-600 self-center">Audio siap</span>}
          </div>

          <button onClick={generate} disabled={loading}
            className="w-full bg-[#800020] text-white font-semibold py-3 rounded-2xl hover:bg-[#5A0016] transition disabled:opacity-60">
            {loading ? 'Meracik...' : 'Racik Konten Sekarang ✨'}
          </button>
        </div>
      )}

      {progress && <div className="mt-3 text-xs text-center text-stone-600">{progress}</div>}
      {error && <div className="mt-3 text-xs text-center text-red-600">{error}</div>}

      {result && (
        <div className="mt-6 space-y-3">
          {finalB64 ? (
            <img src={`data:image/jpeg;base64,${finalB64}`} alt={result.alt_text}
              className="w-full rounded-2xl border border-stone-200" />
          ) : rawSrc ? (
            <img src={rawSrc} alt={result.alt_text} className="w-full rounded-2xl border border-stone-200" />
          ) : null}

          {rawSrc && (
            <div className="bg-white rounded-2xl border border-stone-200 p-3 space-y-2">
              <div className="text-xs font-medium text-stone-700">Teks Promo di Gambar</div>
              {promoHeadlines.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {promoHeadlines.map((h, i) => (
                    <button key={i} onClick={() => setHeadline(h)}
                      className={`text-[11px] px-2 py-1 rounded-lg border ${headline === h ? 'bg-[#800020] text-white border-[#800020]' : 'border-stone-300 text-stone-700'}`}>
                      Varian {i + 1}: {h}
                    </button>
                  ))}
                </div>
              )}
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
            </div>
          )}

          {/* Multi-platform tabs */}
          <div className="bg-white rounded-2xl border border-stone-200 p-3">
            <div className="flex gap-2 mb-3 overflow-x-auto">
              {(['facebook', 'instagram', 'tiktok', 'threads', 'whatsapp', 'reels'] as ResultTab[]).map((t) => (
                <button key={t} onClick={() => setActiveTab(t)}
                  className={`text-xs px-3 py-1.5 rounded-xl border whitespace-nowrap ${activeTab === t ? 'bg-[#800020] text-white border-[#800020]' : 'border-stone-300 text-stone-700'}`}>
                  {t === 'facebook' ? 'Facebook' : t === 'instagram' ? 'Instagram' : t === 'tiktok' ? 'TikTok' : t === 'threads' ? 'Threads' : t === 'whatsapp' ? 'WhatsApp' : 'Reels'}
                </button>
              ))}
            </div>
            {activeTab === 'facebook' && (
              <div className="space-y-2">
                {result.strategi_singkat && <p className="text-[11px] text-stone-500 italic">{result.strategi_singkat}</p>}
                <p className="text-sm text-[#1E1B18] whitespace-pre-wrap">{result.facebook?.caption || result.caption}</p>
                <p className="text-[11px] text-stone-400">{result.facebook?.jumlah_karakter || 0} karakter</p>
                <button onClick={() => copyText(result.facebook?.caption || result.caption)}
                  className="w-full border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin Caption Facebook</button>
              </div>
            )}
            {activeTab === 'instagram' && (
              <div className="space-y-2">
                <p className="text-sm text-[#1E1B18] whitespace-pre-wrap">{result.instagram?.caption || result.caption}</p>
                <p className="text-xs text-[#800020]">{result.hashtags}</p>
                <p className="text-[11px] text-stone-400">{result.instagram?.jumlah_karakter || 0} karakter</p>
                <button onClick={() => copyText(`${result.instagram?.caption || result.caption}\n\n${result.hashtags}`)}
                  className="w-full border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin Caption IG</button>
              </div>
            )}
            {activeTab === 'tiktok' && (
              <div className="space-y-2">
                <p className="text-sm text-[#1E1B18] whitespace-pre-wrap">{result.tiktok?.caption || result.caption}</p>
                <p className="text-[11px] text-stone-400">{result.tiktok?.jumlah_karakter || 0} karakter</p>
                <button onClick={() => copyText(result.tiktok?.caption || result.caption)}
                  className="w-full border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin Caption TikTok</button>
              </div>
            )}
            {activeTab === 'threads' && (
              <div className="space-y-2">
                {(result.threads?.posts || []).map((p, i) => (
                  <div key={i} className="border border-stone-200 rounded-xl p-2 text-sm whitespace-pre-wrap">{p}</div>
                ))}
                <button onClick={() => copyText((result.threads?.posts || []).join('\n\n'))}
                  className="w-full border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin Threads</button>
              </div>
            )}
            {activeTab === 'whatsapp' && (
              <div className="space-y-2">
                <p className="text-sm text-[#1E1B18] whitespace-pre-wrap">{result.wa_broadcast}</p>
                <button onClick={() => copyText(result.wa_broadcast)}
                  className="w-full border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin Pesan WA</button>
              </div>
            )}
            {activeTab === 'reels' && (
              <div className="space-y-2">
                <p className="text-sm text-[#1E1B18] whitespace-pre-wrap">{result.reels_script}</p>
                <button onClick={() => copyText(result.reels_script)}
                  className="w-full border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin Script Reels</button>
              </div>
            )}
            {(() => {
              const ws = lintResult(result, hashtagCount)
              if (ws.length === 0) return null
              return (
                <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800 space-y-1">
                  <div className="font-medium">Catatan kualitas:</div>
                  {ws.map((x, i) => <div key={i}>• {x}</div>)}
                </div>
              )
            })()}
            {result.alt_text && (
              <div className="mt-3 text-xs text-stone-500">
                <span className="font-medium">ALT:</span> {result.alt_text}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button onClick={downloadFoto} className="border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Download Foto</button>
            <button onClick={copyCaption} className="border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Salin Caption</button>
            <button onClick={postingSekarang} className="border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">Posting</button>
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
