import { useEffect, useRef, useState } from 'react'
import UpgradeModal from '../components/UpgradeModal'
import { isFreeUnlimited } from '../../shared/quota'

type Ratio = '1:1' | '4:5'

interface GenResult {
  tier: string
  used: number
  limit: number
  remaining: number
  caption: string
  hashtags: string
  alt_text: string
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

export default function Buat() {
  const [topik, setTopik] = useState('')
  const [ratio, setRatio] = useState<Ratio>('1:1')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<GenResult | null>(null)
  const [finalMediaId, setFinalMediaId] = useState<number | null>(null)
  const [finalB64, setFinalB64] = useState<string>('')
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

  const brandImage = async (rawB64: string, tier: string, brand: any, headline: string): Promise<string> => {
    const drawHeadline = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, text: string, color: string) => {
      const clean = (text || '')
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
      if (!clean) return

      const maxW = canvas.width * 0.86
      const fontSize = Math.round(canvas.width * 0.058)
      const lineH = Math.round(fontSize * 1.22)
      ctx.font = `800 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`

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

      const pad = Math.round(fontSize * 0.7)
      const bandH = lines.length * lineH + pad * 2
      const bandW = maxW + pad * 2
      const x = (canvas.width - bandW) / 2
      const y = pad
      const r = Math.round(fontSize * 0.5)

      const hex = color.replace('#', '')
      const cr = parseInt(hex.slice(0, 2), 16) || 128
      const cg = parseInt(hex.slice(2, 4), 16) || 0
      const cgr = parseInt(hex.slice(4, 6), 16) || 32
      const lum = (0.299 * cr + 0.587 * cg + 0.114 * cgr) / 255
      const textColor = lum > 0.6 ? '#1E1B18' : '#FFFFFF'

      ctx.save()
      ctx.fillStyle = color
      ctx.globalAlpha = 0.92
      ctx.beginPath()
      if (typeof (ctx as any).roundRect === 'function') (ctx as any).roundRect(x, y, bandW, bandH, r)
      else ctx.rect(x, y, bandW, bandH)
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.fillStyle = textColor
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, canvas.width / 2, y + pad + lineH * idx + lineH / 2)
      })
      ctx.restore()
    }

    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        const canvas = canvasRef.current!
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0)
        drawHeadline(ctx, canvas, headline, brand?.warna_utama || '#800020')

        // logo
        const logoB64 = brand?.logo_base64
        if (logoB64) {
          const logo = new Image()
          logo.onload = () => {
            const maxW = canvas.width * 0.18
            const scale = maxW / logo.width
            const w = logo.width * scale
            const h = logo.height * scale
            const pad = canvas.width * 0.03
            const x = canvas.width - w - pad
            const y = canvas.height - h - pad
            // background circle/box
            ctx.fillStyle = 'rgba(255,255,255,0.7)'
            ctx.fillRect(x - pad * 0.5, y - pad * 0.5, w + pad, h + pad)
            ctx.drawImage(logo, x, y, w, h)

            if (tier !== 'PRO') drawWatermark(ctx, canvas)
            finish()
          }
          logo.onerror = () => {
            if (tier !== 'PRO') drawWatermark(ctx, canvas)
            finish()
          }
          logo.src = `data:image/png;base64,${logoB64}`
        } else {
          if (tier !== 'PRO') drawWatermark(ctx, canvas)
          finish()
        }

        function drawWatermark(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
          const text = 'Dibuat dengan RobotKonten'
          const fontSize = Math.max(12, Math.round(canvas.width * 0.028))
          ctx.font = `${fontSize}px system-ui, sans-serif`
          ctx.fillStyle = 'rgba(255,255,255,0.85)'
          const metrics = ctx.measureText(text)
          const pad = fontSize * 0.6
          const x = (canvas.width - metrics.width) / 2
          const y = canvas.height - pad * 1.5
          ctx.fillRect(x - pad, y - fontSize, metrics.width + pad * 2, fontSize + pad)
          ctx.fillStyle = 'rgba(128,0,32,0.9)'
          ctx.fillText(text, x, y)
        }

        function finish() {
          const url = canvas.toDataURL('image/png')
          setFinalB64(stripB64(url))
          resolve(stripB64(url))
        }
      }
      img.onerror = () => resolve('')
      img.src = `data:image/png;base64,${rawB64}`
    })
  }

  const generate = async () => {
    if (!topik.trim()) { setError('Topik wajib diisi'); return }
    setError('')
    setLoading(true)
    setResult(null)
    setFinalMediaId(null)
    setFinalB64('')
    try {
      const brand = getBrand()
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topik, ratio, user_id: user?.id, brand }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal generate')
      setResult(data)

      // brand canvas
      const final = await brandImage(data.image_base64, data.tier, brand, topik)
      if (!final) throw new Error('Gagal memproses gambar')

      // upload final
      const up = await fetch('/api/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user?.id, mime_type: 'image/png', data_base64: final }),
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal')
    } finally {
      setLoading(false)
    }
  }

  const downloadFoto = () => {
    if (!finalB64) return
    const a = document.createElement('a')
    a.href = `data:image/png;base64,${finalB64}`
    a.download = `robotkonten-${Date.now()}.png`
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
        const blob = await (await fetch(`data:image/png;base64,${finalB64}`)).blob()
        const file = new File([blob], 'robotkonten.png', { type: 'image/png' })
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

      {error && <div className="mt-3 text-xs text-center text-red-600">{error}</div>}

      {result && (
        <div className="mt-6 space-y-3">
          {finalMediaId && (
            <img src={`/api/media/${finalMediaId}`} alt={result.alt_text}
              className="w-full rounded-2xl border border-stone-200" />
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