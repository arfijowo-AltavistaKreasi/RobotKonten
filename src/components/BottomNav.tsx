import { NavLink } from 'react-router-dom'

const items = [
  { to: '/', label: 'Beranda', icon: '🏠' },
  { to: '/brand', label: 'Brand DNA', icon: '🧬' },
  { to: '/buat', label: 'Buat', icon: '✨' },
  { to: '/jadwal', label: 'Jadwal', icon: '📅' },
  { to: '/akun', label: 'Akun', icon: '👤' },
]

export default function BottomNav() {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-stone-200 safe-bottom">
      <div className="max-w-lg mx-auto grid grid-cols-5 min-h-[64px]">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium leading-tight ${isActive ? 'text-[#800020]' : 'text-stone-500'}`
            }
          >
            <span className="text-lg leading-none">{it.icon}</span>
            <span>{it.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
