import { useState } from 'react'

const ADMIN_WA = '6283178978953'
const PACKAGES = [
  { id: 'bulanan', label: 'Bulanan', price: 29000, desc: 'Rp 29.000/bln' },
  { id: 'tahunan', label: 'Tahunan Hemat', price: 199000, desc: 'Rp 199.000/thn' },
]

interface Props { open: boolean; onClose: () => void }

export default function UpgradeModal({ open, onClose }: Props) {
  const [pkg, setPkg] = useState('bulanan')
  const [nama, setNama] = useState('')
  const [email, setEmail] = useState('')
  const [usaha, setUsaha] = useState('')
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')

  if (!open) return null

  const submit = async () => {
    setErr('')
    if (!nama || !email) { setErr('Nama dan email wajib diisi'); return }
    setLoading(true)
    try {
      const user = JSON.parse(localStorage.getItem('rk_user') || 'null')
      const selected = PACKAGES.find((p) => p.id === pkg)!
      const r = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user?.id,
          nama,
          email,
          paket: selected.label,
          nominal: `Rp ${selected.price.toLocaleString('id-ID')}`,
        }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Gagal')
      const msg = `Halo Admin, saya ingin upgrade ke Tier PRO.\nID Order: ${d.id_order}\nNama: ${nama}\nEmail: ${email}\nUsaha: ${usaha}\nPaket: ${selected.label}\nNominal: Rp ${selected.price.toLocaleString('id-ID')}`
      const waUrl = `https://wa.me/${ADMIN_WA}?text=${encodeURIComponent(msg)}`
      window.location.href = waUrl
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-2xl p-4 max-w-sm w-full space-y-3">
        <div className="font-bold text-[#1E1B18]">Upgrade ke Tier PRO</div>
        <ul className="text-xs text-stone-600 space-y-1">
          <li>• 250 konten/bulan</li>
          <li>• Kalender Terjadwal Tgl 1–30/31 batch per 5 hari</li>
          <li>• Bebas watermark</li>
          <li>• Simpan multi-Brand DNA di cloud</li>
          <li>• Pengingat jadwal PWA</li>
        </ul>
        <div className="flex gap-2">
          {PACKAGES.map((p) => (
            <button key={p.id} onClick={() => setPkg(p.id)}
              className={`flex-1 text-xs py-2 rounded-xl border ${pkg === p.id ? 'bg-[#800020] text-white border-[#800020]' : 'border-stone-300'}`}>
              {p.desc}
            </button>
          ))}
        </div>
        <input value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Nama" className="w-full text-xs px-3 py-2 rounded-xl border border-stone-300" />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email Akun" className="w-full text-xs px-3 py-2 rounded-xl border border-stone-300" />
        <input value={usaha} onChange={(e) => setUsaha(e.target.value)} placeholder="Nama Usaha" className="w-full text-xs px-3 py-2 rounded-xl border border-stone-300" />
        {err && <div className="text-xs text-red-600">{err}</div>}
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 border border-stone-300 text-stone-700 text-xs py-2 rounded-xl">Tutup</button>
          <button onClick={submit} disabled={loading} className="flex-1 bg-[#800020] text-white text-xs font-semibold py-2 rounded-xl disabled:opacity-50">
            {loading ? 'Memproses...' : 'Lanjut Konfirmasi Pembayaran via WA'}
          </button>
        </div>
      </div>
    </div>
  )
}