import { useMemo, useRef, useState } from 'react'
import UpgradeModal from '../components/UpgradeModal'

interface ContentDay {
  day: number
  date: string
  topic: string
  status: 'idle' | 'processing' | 'done' | 'error'
  progress?: string
  mediaId?: number
  caption?: string
  hashtags?: string
  alt_text?: string
  finalB64?: string
}

function getUser() { try { return JSON.parse(localStorage.getItem('rk_user') || 'null') } catch { return null } }
function getBrand() { try { return JSON.parse(localStorage.getItem('rk_brand') || 'null') } catch { return null } }
function stripB64(s: string) { return s.replace(/^data:[^,]+,/, '') }

async function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const maxDim = 800
        let w = img.width, h = img.height
        if (w > maxDim || h > maxDim) { const s = maxDim / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s) }
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) { reject(new Error('no canvas')); return }
        ctx.drawImage(img, 0, 0, w, h)
        resolve(stripB64(canvas.toDataURL('image/jpeg', 0.8)))
      }
      img.onerror = () => reject(new Error('img load fail'))
      img.src = reader.result as string
    }
    reader.onerror = () => reject(new Error('read fail'))
    reader.readAsDataURL(file)
  })
}

const PRIME_TIMES = ['11:30', '17:00', '19:30']

function daysInMonth(y: number, m: number) { return new Date(y, m + 1, 0).getDate() }
const NOW = new Date()

export default function Jadwal() {
  const user = getUser()
  const tier = user?.tier || 'FREE'
  const isPro = tier === 'PRO'

  const year = NOW.getFullYear()
  const month = NOW.getMonth()
  const dim = daysInMonth(year, month)

  const [topics, setTopics] = useState<string[]>(Array(31).fill(''))
  const [pasteText, setPasteText] = useState('')
  const [dayStatus, setDayStatus] = useState<Record<number, Partial<ContentDay>>>({})
  const [reminderTime, setReminderTime] = useState('17:00')
  const [customTime, setCustomTime] = useState('')
  const [pushStatus, setPushStatus] = useState('')
  const [processingBatch, setProcessingBatch] = useState<number | null>(null)
  const [progressText, setProgressText] = useState('')
  const [toast, setToast] = useState('')
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [heroImage, setHeroImage] = useState('')
  const [heroPreview, setHeroPreview] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const days = useMemo<ContentDay[]>(() => {
    const arr: ContentDay[] = []
    for (let d = 1; d <= dim; d++) {
      const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const st = dayStatus[d] || {}
      arr.push({ day: d, date, topic: topics[d] || '', status: 'idle', ...st })
    }
    return arr
  }, [year, month, dim, topics, dayStatus])

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2500) }

  const setTopic = (day: number, val: string) => {
    setTopics((prev) => { const n = [...prev]; n[day] = val; return n })
  }

  const parsePaste = () => {
    const lines = pasteText.split('\n').map((l) => l.trim()).filter(Boolean)
    const n = [...topics]
    for (const line of lines) {
      // format: "Tgl 1: topic" or "1. topic" or "1: topic"
      const m = line.match(/^(?:tgl\.?\s*)?(\d+)[.:)-]?\s*(.*)$/i)
      if (m) {
        const d = parseInt(m[1], 10)
        if (d >= 1 && d <= 31) n[d] = m[2].trim()
      }
    }
    setTopics(n)
    showToast('Topik terpetakan')
  }

  const generateTopicsAI = async () => {
    const brand = getBrand()
    try {
      const r = await fetch('/api/topics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand, image: heroImage || undefined, imageMime: 'image/jpeg' }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Gagal')
      const t = d.topics || []
      const n = [...topics]
      for (let i = 0; i < 30 && i < t.length; i++) n[i + 1] = t[i]
      setTopics(n)
      showToast('30 topik berhasil diracik')
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal')
    }
  }

  const brandImage = async (rawB64: string, tier: string, brand: any): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image()
      img.onload = () => {
        const canvas = canvasRef.current!
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0)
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
            ctx.fillStyle = 'rgba(255,255,255,0.7)'
            ctx.fillRect(x - pad * 0.5, y - pad * 0.5, w + pad, h + pad)
            ctx.drawImage(logo, x, y, w, h)
            if (tier !== 'PRO') drawWatermark(ctx, canvas)
            finish()
          }
          logo.onerror = () => { if (tier !== 'PRO') drawWatermark(ctx, canvas); finish() }
          logo.src = `data:image/png;base64,${logoB64}`
        } else {
          if (tier !== 'PRO') drawWatermark(ctx, canvas)
          finish()
        }
        function drawWatermark(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
          const text = 'Dibuat dengan RobotKonten'
          const fontSize = Math.max(12, Math.round(canvas.width * 0.028))
          ctx.font = `${fontSize}px system-ui, sans-serif`
          const metrics = ctx.measureText(text)
          const pad = fontSize * 0.6
          const x = (canvas.width - metrics.width) / 2
          const y = canvas.height - pad * 1.5
          ctx.fillStyle = 'rgba(255,255,255,0.85)'
          ctx.fillRect(x - pad, y - fontSize, metrics.width + pad * 2, fontSize + pad)
          ctx.fillStyle = 'rgba(128,0,32,0.9)'
          ctx.fillText(text, x, y)
        }
        function finish() {
          resolve(stripB64(canvas.toDataURL('image/png')))
        }
      }
      img.onerror = () => resolve('')
      img.src = `data:${rawB64.startsWith('/9j/') ? 'image/jpeg' : 'image/png'};base64,${rawB64}`
    })
  }

  const processBatch = async (batchIndex: number) => {
    if (!isPro) { setShowUpgrade(true); return }
    const start = batchIndex * 5 + 1
    const end = Math.min(start + 4, dim)
    const user = getUser()
    const brand = getBrand()
    setProcessingBatch(batchIndex)
    for (let d = start; d <= end; d++) {
      const topic = topics[d]?.trim()
      if (!topic) continue
      setProgressText(`Meracik Hari ke-${d - start + 1}/5...`)
      setDayStatus((prev) => ({ ...prev, [d]: { ...(prev[d] || {}), status: 'processing', progress: `Meracik ${d}` } }))
      try {
        const r = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ topik: topic, ratio: '1:1', user_id: user?.id, brand, image: heroImage || undefined, imageMime: 'image/jpeg' }),
        })
        const data = await r.json()
        if (!r.ok) throw new Error(data.error || 'Gagal')
        const final = await brandImage(data.image_base64, 'PRO', brand)
        // upload final
        const up = await fetch('/api/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: user?.id, mime_type: 'image/png', data_base64: final }),
        })
        const upd = await up.json()
        const mid = upd.media_id
        // save content
        const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
        await fetch('/api/content', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: user?.id,
            topik: topic,
            image_media_id: mid,
            caption: data.caption,
            hashtags: data.hashtags,
            alt_text: data.alt_text,
            status: 'Siap Posting',
            tanggal_jadwal: date,
          }),
        })
        setDayStatus((prev) => ({ ...prev, [d]: { ...(prev[d] || {}), status: 'done', mediaId: mid, caption: data.caption, hashtags: data.hashtags, alt_text: data.alt_text, finalB64: final } }))
      } catch (e) {
        setDayStatus((prev) => ({ ...prev, [d]: { ...(prev[d] || {}), status: 'error', progress: e instanceof Error ? e.message : 'Gagal' } }))
      }
    }
    setProcessingBatch(null)
    setProgressText('')
    showToast(`Batch ${batchIndex + 1} selesai`)
  }

  const enablePush = async () => {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) { setPushStatus('Browser tidak mendukung notifikasi'); return }
    const perm = await Notification.requestPermission()
    if (perm !== 'granted') { setPushStatus('Izin notifikasi ditolak'); return }
    try {
      const reg = await navigator.serviceWorker.ready
      const vapidRes = await fetch('/api/push/vapid')
      const vapid = await vapidRes.json()
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapid.publicKey ? urlBase64ToUint8Array(vapid.publicKey) : undefined,
      })
      const jsonSub = sub.toJSON()
      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user?.id,
          endpoint: jsonSub.endpoint,
          keys: jsonSub.keys,
          jam_pengingat: reminderTime,
        }),
      })
      setPushStatus('Pengingat aktif')
    } catch (e) {
      setPushStatus(e instanceof Error ? e.message : 'Gagal aktifkan')
    }
  }

  const postNow = async (d: ContentDay) => {
    const caption = `${d.caption || ''}\n\n${d.hashtags || ''}`
    await navigator.clipboard.writeText(caption).catch(() => {})
    showToast('Caption tersalin! Tinggal tempel di sosmed')
    try {
      if (d.finalB64 && navigator.share) {
        const blob = await (await fetch(`data:image/png;base64,${d.finalB64}`)).blob()
        const file = new File([blob], 'robotkonten.png', { type: 'image/png' })
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], text: caption })
          return
        }
      }
      if (navigator.share) await navigator.share({ text: caption })
    } catch {}
  }

  const googleCalendarLink = () => {
    const t = reminderTime || '17:00'
    const [hh, mm] = t.split(':')
    const d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(parseInt(hh, 10), parseInt(mm, 10), 0, 0)
    const start = d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
    const end = new Date(d.getTime() + 15 * 60000).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
    const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=Posting+Konten+RobotKonten&dates=${start}/${end}&details=Jangan+lupa+posting+konten+hari+ini`
    window.open(url, '_blank')
  }

  const batches = []
  for (let i = 0; i * 5 + 1 <= dim; i++) batches.push(i)

  return (
    <div className="max-w-lg mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-[#1E1B18] mb-1">Jadwal 30 Hari</h1>
      <p className="text-xs text-stone-500 mb-4">Kalender konten terjadwal Tgl 1–{dim}.</p>

      {/* Reminder time */}
      <div className="bg-white rounded-2xl border border-stone-200 p-3 mb-4">
        <div className="text-xs font-medium text-stone-700 mb-2">Jam Pengingat Posting Harian</div>
        <div className="flex gap-2 flex-wrap mb-2">
          {PRIME_TIMES.map((t) => (
            <button key={t} onClick={() => setReminderTime(t)}
              className={`text-xs px-3 py-1.5 rounded-xl border ${reminderTime === t ? 'bg-[#800020] text-white border-[#800020]' : 'border-stone-300 text-stone-700'}`}>
              {t} WIB
            </button>
          ))}
          <input type="time" value={customTime} onChange={(e) => { setCustomTime(e.target.value); if (e.target.value) setReminderTime(e.target.value) }}
            className="text-xs px-2 py-1.5 rounded-xl border border-stone-300" />
        </div>
        <div className="flex gap-2">
          <button onClick={enablePush}
            className="flex-1 bg-[#800020] text-white text-xs font-semibold py-2 rounded-xl">
            Aktifkan Pengingat Notifikasi PWA
          </button>
          <button onClick={googleCalendarLink}
            className="flex-1 border border-[#800020] text-[#800020] text-xs font-semibold py-2 rounded-xl">
            Simpan ke Google Calendar
          </button>
        </div>
        {pushStatus && <div className="text-xs text-stone-600 mt-2">{pushStatus}</div>}
      </div>

      {/* Input topics */}
      <div className="bg-white rounded-2xl border border-stone-200 p-3 mb-4 space-y-2">
        <div className="text-xs font-medium text-stone-700">Rencana Topik Tgl 1–{dim}</div>
        <div>
          <label className="text-[11px] font-medium text-stone-500">Foto Produk Unggulan (opsional)</label>
          <input type="file" accept="image/*" className="w-full mt-1 text-xs"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try { const b = await compressImage(f); setHeroImage(b); setHeroPreview(`data:image/jpeg;base64,${b}`) }
              catch (err) { console.error(err) }
            }} />
          {heroPreview && <img src={heroPreview} alt="hero" className="w-16 h-16 object-cover mt-2 rounded-xl border" />}
        </div>
        <button onClick={generateTopicsAI}
          className="w-full bg-gradient-to-r from-[#5A0016] to-[#9B1134] text-white text-xs font-semibold py-2 rounded-xl">
          ✨ Racikkan 30 Topik Otomatis
        </button>
        <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={3}
          placeholder={'Tempel daftar per baris, misal:\nTgl 1: Kopi Arabica\nTgl 2: Kopi Robusta'}
          className="w-full text-xs px-3 py-2 rounded-xl border border-stone-300" />
        <button onClick={parsePaste} className="w-full border border-stone-300 text-stone-700 text-xs font-medium py-2 rounded-xl">
          Petakan Daftar
        </button>
        <div className="max-h-64 overflow-y-auto space-y-1">
          {days.map((d) => (
            <div key={d.day} className="flex items-center gap-2">
              <span className="text-xs text-stone-500 w-12 shrink-0">Tgl {d.day}</span>
              <input value={topics[d.day] || ''} onChange={(e) => setTopic(d.day, e.target.value)}
                className="flex-1 text-xs px-2 py-1 rounded-lg border border-stone-300" />
            </div>
          ))}
        </div>
      </div>

      {/* Batch buttons */}
      {processingBatch !== null && (
        <div className="mb-3 text-xs text-center text-[#800020] font-medium">{progressText}</div>
      )}
      <div className="space-y-2 mb-4">
        {batches.map((b) => {
          const start = b * 5 + 1
          const end = Math.min(start + 4, dim)
          return (
            <button key={b} onClick={() => processBatch(b)} disabled={processingBatch !== null}
              className="w-full border border-[#800020] text-[#800020] text-xs font-semibold py-2.5 rounded-xl hover:bg-[#F3E6EA] disabled:opacity-50">
              Proses Batch Tanggal {start}–{end}
            </button>
          )
        })}
      </div>

      {/* Day cards */}
      <div className="space-y-3 mb-6">
        {days.map((d) => (
          <div key={d.day} className="bg-white rounded-2xl border border-stone-200 p-3">
            <div className="flex items-center justify-between mb-1">
              <div className="text-sm font-semibold text-[#1E1B18]">Hari {d.day} · {d.date}</div>
              {d.status === 'done' && <span className="text-xs text-green-600 font-medium">Siap Posting</span>}
              {d.status === 'processing' && <span className="text-xs text-[#800020]">Memproses...</span>}
              {d.status === 'error' && <span className="text-xs text-red-600">Gagal</span>}
            </div>
            <div className="text-xs text-stone-500 mb-2">{d.topic || '-'}</div>
            {d.mediaId && (
              <img src={`/api/media/${d.mediaId}`} alt={d.alt_text} className="w-full rounded-xl mb-2" />
            )}
            {d.caption && (
              <div className="text-xs text-stone-700 mb-2 whitespace-pre-wrap">{d.caption}</div>
            )}
            {d.status === 'done' && (
              <button onClick={() => postNow(d)}
                className="w-full bg-[#800020] text-white text-xs font-semibold py-2 rounded-xl">
                Posting Sekarang 📤
              </button>
            )}
          </div>
        ))}
      </div>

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

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i)
  return outputArray
}