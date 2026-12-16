import { useState } from 'react'

const DEFAULT_COLOR = '#800020'

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => {
      const res = r.result as string
      resolve(res.split(',')[1] || res)
    }
    r.onerror = reject
    r.readAsDataURL(file)
  })
}

export default function Brand() {
  const user = (() => { try { return JSON.parse(localStorage.getItem('rk_user') || 'null') } catch { return null } })()
  const existing = (() => { try { return JSON.parse(localStorage.getItem('rk_brand') || 'null') } catch { return null } })()

  const [namaBrand, setNamaBrand] = useState(existing?.nama_brand || '')
  const [bidang, setBidang] = useState(existing?.bidang_usaha || '')
  const [target, setTarget] = useState(existing?.target_audiens || '')
  const [gaya, setGaya] = useState(existing?.gaya_bahasa || '')
  const [brief, setBrief] = useState(existing?.brief_style || '')
  const [warna, setWarna] = useState(existing?.warna_utama || DEFAULT_COLOR)
  const [logoB64, setLogoB64] = useState<string | null>(existing?.logo_base64 || null)
  const [logoName, setLogoName] = useState('')
  const [status, setStatus] = useState('')

  const onLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    setLogoName(f.name)
    const b64 = await fileToBase64(f)
    setLogoB64(b64)
  }

  const save = async () => {
    const data = {
      nama_brand: namaBrand,
      bidang_usaha: bidang,
      target_audiens: target,
      gaya_bahasa: gaya,
      brief_style: brief,
      warna_utama: warna,
      logo_base64: logoB64,
    }
    localStorage.setItem('rk_brand', JSON.stringify(data))

    if (user) {
      try {
        const res = await fetch('/api/brand', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: user.id, ...data }),
        })
        if (!res.ok) throw new Error('gagal')
        setStatus('Tersimpan & disinkronkan ke Cloud D1')
      } catch {
        setStatus('Tersimpan lokal (sinkron gagal)')
      }
    } else {
      setStatus('Tersimpan di browser (mode FREE)')
    }
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-[#1E1B18] mb-1">Brand DNA / Identitas Konten</h1>
      <p className="text-xs text-stone-500 mb-4">Isi sekali di awal. Bisa diubah kapan saja.</p>

      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-stone-700">Nama Brand / Usaha</label>
          <input value={namaBrand} onChange={(e) => setNamaBrand(e.target.value)}
            className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
        </div>
        <div>
          <label className="text-xs font-medium text-stone-700">Bidang Usaha</label>
          <input value={bidang} onChange={(e) => setBidang(e.target.value)} placeholder="Coffeeshop, Fashion, Jasa Bengkel, Kuliner"
            className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
        </div>
        <div>
          <label className="text-xs font-medium text-stone-700">Target Audiens</label>
          <input value={target} onChange={(e) => setTarget(e.target.value)}
            className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
        </div>
        <div>
          <label className="text-xs font-medium text-stone-700">Gaya Bahasa</label>
          <input value={gaya} onChange={(e) => setGaya(e.target.value)} placeholder="Santai akrab, pakai 'Sobat Ngopi'"
            className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
        </div>
        <div>
          <label className="text-xs font-medium text-stone-700">Brief Identitas & Gaya Konten</label>
          <textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={4}
            placeholder="Gaya foto estetik hangat tone coklat krem, bahasa caption santai akrab..."
            className="w-full mt-1 px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
        </div>
        <div>
          <label className="text-xs font-medium text-stone-700">Upload Logo Usaha (PNG/JPG)</label>
          <input type="file" accept="image/png,image/jpeg" onChange={onLogo}
            className="w-full mt-1 text-sm" />
          {logoName && <div className="text-xs text-stone-500 mt-1">{logoName}</div>}
          {logoB64 && <img src={`data:image/png;base64,${logoB64}`} alt="logo" className="w-16 h-16 object-contain mt-2 rounded-xl border" />}
        </div>
        <div>
          <label className="text-xs font-medium text-stone-700">Warna Utama Brand</label>
          <div className="flex items-center gap-2 mt-1">
            <input type="color" value={warna} onChange={(e) => setWarna(e.target.value)} className="w-10 h-10 rounded-xl border-0" />
            <input value={warna} onChange={(e) => setWarna(e.target.value)} className="flex-1 px-3 py-2 rounded-xl border border-stone-300" />
          </div>
        </div>

        <button onClick={save} className="w-full bg-[#800020] text-white font-semibold py-3 rounded-2xl hover:bg-[#5A0016] transition">
          Simpan Brand DNA
        </button>
        {status && <div className="text-xs text-center text-stone-600">{status}</div>}
      </div>
    </div>
  )
}