import { useState } from 'react'
import UpgradeModal from '../components/UpgradeModal'

export default function Akun() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [nama, setNama] = useState('')
  const [namaBisnis, setNamaBisnis] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('')
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem('rk_user') || 'null') } catch { return null } })
  const [showUpgrade, setShowUpgrade] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setStatus('')
    const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login'
    const body = mode === 'register'
      ? { nama, nama_bisnis: namaBisnis, email, password }
      : { email, password }
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Gagal')
      if (data.user) {
        localStorage.setItem('rk_user', JSON.stringify(data.user))
        setUser(data.user)
        setStatus('Berhasil')
      } else {
        setStatus(data.message || 'Berhasil')
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Gagal')
    }
  }

  const logout = () => {
    localStorage.removeItem('rk_user')
    setUser(null)
  }

  if (user) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-6">
        <h1 className="text-xl font-bold text-[#1E1B18] mb-2">Akun</h1>
        <div className="bg-white rounded-2xl p-4 border border-stone-200 space-y-1">
          <div className="text-sm"><span className="text-stone-500">Nama:</span> {user.nama}</div>
          <div className="text-sm"><span className="text-stone-500">Bisnis:</span> {user.nama_bisnis}</div>
          <div className="text-sm"><span className="text-stone-500">Email:</span> {user.email}</div>
          <div className="text-sm"><span className="text-stone-500">Tier:</span> {user.tier}</div>
        </div>
        {user.tier !== 'PRO' && (
          <button onClick={() => setShowUpgrade(true)} className="mt-3 w-full bg-[#800020] text-white font-semibold py-3 rounded-2xl">
            Upgrade ke PRO
          </button>
        )}
        <button onClick={logout} className="mt-4 w-full border border-[#800020] text-[#800020] font-semibold py-3 rounded-2xl">
          Keluar
        </button>
        <UpgradeModal open={showUpgrade} onClose={() => setShowUpgrade(false)} />
      </div>
    )
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-[#1E1B18] mb-4">{mode === 'login' ? 'Masuk' : 'Daftar Akun'}</h1>
      <form onSubmit={submit} className="space-y-3">
        {mode === 'register' && (
          <>
            <input value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Nama" required
              className="w-full px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
            <input value={namaBisnis} onChange={(e) => setNamaBisnis(e.target.value)} placeholder="Nama Bisnis" required
              className="w-full px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
          </>
        )}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required
          className="w-full px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" required
          className="w-full px-3 py-2 rounded-xl border border-stone-300 focus:outline-none focus:border-[#800020]" />
        <button type="submit" className="w-full bg-[#800020] text-white font-semibold py-3 rounded-2xl hover:bg-[#5A0016] transition">
          {mode === 'login' ? 'Masuk' : 'Daftar'}
        </button>
      </form>
      <button
        onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
        className="mt-3 w-full text-sm text-[#800020]"
      >
        {mode === 'login' ? 'Belum punya akun? Daftar' : 'Sudah punya akun? Masuk'}
      </button>
      {status && <div className="mt-3 text-xs text-center text-stone-600">{status}</div>}
    </div>
  )
}