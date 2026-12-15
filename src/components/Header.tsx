import { Link } from 'react-router-dom'

export default function Header() {
  const user = (() => {
    try { return JSON.parse(localStorage.getItem('rk_user') || 'null') } catch { return null }
  })()

  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-stone-200">
      <div className="max-w-md mx-auto px-4 h-14 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2">
          <img src="/favicon.svg" alt="RobotKonten" className="w-8 h-8" />
          <div className="leading-tight">
            <div className="text-base font-bold bg-gradient-to-r from-[#5A0016] to-[#9B1134] bg-clip-text text-transparent">
              RobotKonten
            </div>
            <div className="text-[10px] text-stone-500">AI Social Media Content</div>
          </div>
        </Link>
        <Link
          to="/akun"
          className="text-sm font-medium px-3 py-1.5 rounded-xl bg-[#800020] text-white hover:bg-[#5A0016] transition"
        >
          {user ? (user.nama || 'Profil') : 'Masuk'}
        </Link>
      </div>
    </header>
  )
}