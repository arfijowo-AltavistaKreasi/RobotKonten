import { useEffect, useState } from 'react'

function getPw() { return localStorage.getItem('rk_admin_pw') || '' }
function setPw(p: string) { localStorage.setItem('rk_admin_pw', p) }

export default function Dashboard() {
  const [password, setPassword] = useState(getPw())
  const [authed, setAuthed] = useState(!!getPw())
  const [tab, setTab] = useState<'stats' | 'orders' | 'users' | 'vapid'>('stats')
  const [stats, setStats] = useState<any>(null)
  const [orders, setOrders] = useState<any[]>([])
  const [orderFilter, setOrderFilter] = useState('Semua')
  const [users, setUsers] = useState<any[]>([])
  const [q, setQ] = useState('')
  const [vapidPub, setVapidPub] = useState('')
  const [vapidPriv, setVapidPriv] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    // swap manifest for dashboard PWA
    const link = document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null
    if (link) link.href = '/manifest-dashboard.webmanifest'
    document.title = 'RobotKonten Admin'
  }, [])

  const login = () => { setPw(password); setAuthed(true) }

  const loadStats = async () => {
    const r = await fetch(`/api/admin/stats?password=${encodeURIComponent(password)}`)
    const d = await r.json()
    if (r.ok) setStats(d)
    else setMsg(d.error || 'Gagal')
  }
  const loadOrders = async () => {
    const r = await fetch(`/api/admin/orders?password=${encodeURIComponent(password)}&status=${encodeURIComponent(orderFilter)}`)
    const d = await r.json()
    if (r.ok) setOrders(d.orders || [])
  }
  const loadUsers = async () => {
    const r = await fetch(`/api/admin/users?password=${encodeURIComponent(password)}&q=${encodeURIComponent(q)}`)
    const d = await r.json()
    if (r.ok) setUsers(d.users || [])
  }

  useEffect(() => {
    if (!authed) return
    if (tab === 'stats') {
      fetch(`/api/admin/stats?password=${encodeURIComponent(password)}`).then((r) => r.json()).then((d) => { if (d.totalUsers !== undefined) setStats(d) })
    }
    if (tab === 'orders') {
      fetch(`/api/admin/orders?password=${encodeURIComponent(password)}&status=${encodeURIComponent(orderFilter)}`).then((r) => r.json()).then((d) => { if (d.orders) setOrders(d.orders) })
    }
    if (tab === 'users') {
      fetch(`/api/admin/users?password=${encodeURIComponent(password)}&q=${encodeURIComponent(q)}`).then((r) => r.json()).then((d) => { if (d.users) setUsers(d.users) })
    }
  }, [authed, tab, orderFilter, q, password])

  const activate = async (order: any) => {
    const r = await fetch('/api/admin/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, order_id: order.id }),
    })
    const d = await r.json()
    if (r.ok) { setMsg('PRO diaktifkan'); loadOrders(); loadStats() }
    else setMsg(d.error || 'Gagal')
  }

  const changeTier = async (u: any, tier: string) => {
    const r = await fetch('/api/admin/tier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, user_id: u.id, tier }),
    })
    const d = await r.json()
    if (r.ok) { setMsg('Tier diubah'); loadUsers() }
    else setMsg(d.error || 'Gagal')
  }

  const resetQuota = async (u: any) => {
    const r = await fetch('/api/admin/resetquota', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, user_id: u.id }),
    })
    const d = await r.json()
    if (r.ok) { setMsg('Kuota direset'); loadUsers() }
    else setMsg(d.error || 'Gagal')
  }

  const genVapid = async () => {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
    const pubRaw = await crypto.subtle.exportKey('raw', kp.publicKey)
    const privPkcs8 = await crypto.subtle.exportKey('pkcs8', kp.privateKey)
    setVapidPub(b64u(pubRaw))
    setVapidPriv(b64(privPkcs8))
  }

  if (!authed) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-6">
        <h1 className="text-xl font-bold text-[#1E1B18] mb-4">Admin Login</h1>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password Admin"
          className="w-full px-3 py-2 rounded-xl border border-stone-300 mb-3" />
        <button onClick={login} className="w-full bg-[#800020] text-white font-semibold py-3 rounded-2xl">Masuk</button>
      </div>
    )
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-6">
      <h1 className="text-xl font-bold text-[#1E1B18] mb-3">Dashboard Admin</h1>
      <div className="flex gap-2 mb-4 flex-wrap">
        {(['stats', 'orders', 'users', 'vapid'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`text-xs px-3 py-1.5 rounded-xl border ${tab === t ? 'bg-[#800020] text-white border-[#800020]' : 'border-stone-300'}`}>
            {t}
          </button>
        ))}
      </div>
      {msg && <div className="text-xs text-stone-600 mb-3">{msg}</div>}

      {tab === 'stats' && stats && (
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Total User" value={stats.totalUsers} />
          <Stat label="FREE" value={stats.free} />
          <Stat label="PRO" value={stats.pro} />
          <Stat label="Konten" value={stats.totalContents} />
          <Stat label="Media" value={stats.totalMedia} />
          <Stat label="Order Pending" value={stats.pendingOrders} />
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          <div className="flex gap-2 flex-wrap">
            {['Semua', 'PENDING', 'PAID'].map((s) => (
              <button key={s} onClick={() => setOrderFilter(s)}
                className={`text-xs px-3 py-1.5 rounded-xl border ${orderFilter === s ? 'bg-[#800020] text-white border-[#800020]' : 'border-stone-300'}`}>
                {s}
              </button>
            ))}
          </div>
          {orders.map((o) => (
            <div key={o.id} className="bg-white rounded-2xl border border-stone-200 p-3 text-xs">
              <div className="font-semibold">{o.id_order}</div>
              <div>{o.nama} · {o.email}</div>
              <div>{o.paket} · {o.nominal} · {o.status}</div>
              {o.status === 'PENDING' && (
                <button onClick={() => activate(o)} className="mt-2 bg-[#800020] text-white text-xs font-semibold px-3 py-1.5 rounded-xl">
                  Aktifkan PRO
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-3">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama/email/brand" className="w-full text-xs px-3 py-2 rounded-xl border border-stone-300" />
          {users.map((u) => (
            <div key={u.id} className="bg-white rounded-2xl border border-stone-200 p-3 text-xs">
              <div className="font-semibold">{u.nama} ({u.tier})</div>
              <div>{u.email}</div>
              <div>Brand: {u.nama_brand || u.nama_bisnis || '-'}</div>
              <div>Kuota: {u.kuota_terpakai} · Daftar: {u.created_at}</div>
              <div className="flex gap-2 mt-2">
                <button onClick={() => changeTier(u, u.tier === 'PRO' ? 'FREE' : 'PRO')} className="border border-stone-300 text-xs px-2 py-1 rounded-lg">
                  {u.tier === 'PRO' ? 'Jadikan FREE' : 'Jadikan PRO'}
                </button>
                <button onClick={() => resetQuota(u)} className="border border-stone-300 text-xs px-2 py-1 rounded-lg">Reset Kuota</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'vapid' && (
        <div className="space-y-3">
          <button onClick={genVapid} className="bg-[#800020] text-white text-xs font-semibold px-3 py-2 rounded-xl">Generate VAPID Key</button>
          {vapidPub && (
            <div className="bg-white rounded-2xl border border-stone-200 p-3 text-xs space-y-2">
              <div><span className="font-medium">Public:</span> {vapidPub}</div>
              <div><span className="font-medium">Private:</span> {vapidPriv}</div>
              <div className="text-stone-500">Salin ke Cloudflare Secrets: VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY (PKCS8 base64).</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: any }) {
  return (
    <div className="bg-white rounded-2xl border border-stone-200 p-3 text-center">
      <div className="text-lg font-bold text-[#800020]">{value}</div>
      <div className="text-xs text-stone-500">{label}</div>
    </div>
  )
}

function b64u(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function b64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}