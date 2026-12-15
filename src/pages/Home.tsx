import { useState } from 'react'
import { Link } from 'react-router-dom'
import UpgradeModal from '../components/UpgradeModal'
import { isFreeUnlimited } from '../../shared/quota'

export default function Home() {
  const [open, setOpen] = useState(false)
  const [freeUnlimited] = useState(() => isFreeUnlimited())
  return (
    <div className="max-w-md mx-auto px-4 pt-6">
      <section className="text-center">
        <span className="inline-block text-xs px-3 py-1 rounded-full bg-[#F3E6EA] text-[#800020] mb-3">
          ✨ Asisten AI Konten Sosmed UMKM
        </span>
        <h1 className="text-2xl font-bold text-[#1E1B18] leading-tight">
          Bikin Foto & Caption Sosmed Siap Posting dalam 30 Detik
        </h1>
        <p className="text-sm text-stone-600 mt-2">
          Pabrik konten otomatis berbasis Brand DNA usahamu. Stok foto, caption, & jadwal 30 hari dalam satu ketukan.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <Link
            to="/buat"
            className="bg-[#800020] text-white font-semibold py-3 rounded-2xl hover:bg-[#5A0016] transition"
          >
            {freeUnlimited ? 'Mulai Gratis (Unlimited s/d 20 Des 2026) →' : 'Mulai Gratis (3 Konten/Hari) →'}
          </Link>
          <Link
            to="/jadwal"
            className="border border-[#800020] text-[#800020] font-semibold py-3 rounded-2xl hover:bg-[#F3E6EA] transition"
          >
            Lihat Jadwal 30 Hari
          </Link>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-bold text-[#1E1B18] mb-3">Cara Kerja 3 Langkah</h2>
        <div className="space-y-2">
          {[
            { n: '1', t: 'Isi Identitas Brand', d: 'Brief gaya & logo usahamu' },
            { n: '2', t: 'Proses AI Otomatis', d: 'Foto + caption + ALT text instan' },
            { n: '3', t: 'Bagikan ke Sosmed', d: 'Jadwal & pengingat PWA' },
          ].map((s) => (
            <div key={s.n} className="flex gap-3 items-start bg-white rounded-2xl p-3 border border-stone-200">
              <div className="w-8 h-8 rounded-full bg-[#800020] text-white flex items-center justify-center font-bold text-sm shrink-0">
                {s.n}
              </div>
              <div>
                <div className="font-semibold text-sm text-[#1E1B18]">{s.t}</div>
                <div className="text-xs text-stone-500">{s.d}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8 mb-6">
        <h2 className="text-lg font-bold text-[#1E1B18] mb-3">Paket</h2>
        <div className="grid gap-3">
          <div className="bg-white rounded-2xl p-4 border border-stone-200">
            <div className="font-bold text-[#1E1B18]">Tier FREE (Gratis Selamanya)</div>
            <ul className="text-xs text-stone-600 mt-2 space-y-1 list-disc list-inside">
              {freeUnlimited ? (
                <li>Unlimited konten/hari sampai 20 Des 2026 (WIB), lalu kembali maksimal 3 konten/hari mulai 21 Des 2026</li>
              ) : (
                <li>Maksimal 3 konten/hari</li>
              )}
              <li>1 profil Brand DNA di browser</li>
              <li>Watermark kecil RobotKonten di sudut gambar</li>
            </ul>
          </div>
          <div className="bg-gradient-to-br from-[#5A0016] to-[#9B1134] text-white rounded-2xl p-4">
            <div className="font-bold">Tier PRO (Bulanan/Tahunan)</div>
            <button onClick={() => setOpen(true)} className="mt-3 bg-white text-[#800020] text-xs font-semibold px-3 py-1.5 rounded-xl">
              Upgrade Sekarang
            </button>
            <ul className="text-xs mt-2 space-y-1 list-disc list-inside opacity-95">
              <li>Hingga 250 konten/bulan</li>
              <li>Kalender Konten Terjadwal Tgl 1–30/31 (bertahap per 5 hari)</li>
              <li>Bebas watermark</li>
              <li>Simpan multi-brand di Cloud D1</li>
              <li>Pengingat notifikasi jadwal PWA</li>
            </ul>
          </div>
        </div>
      </section>
      <UpgradeModal open={open} onClose={() => setOpen(false)} />
    </div>
  )
}