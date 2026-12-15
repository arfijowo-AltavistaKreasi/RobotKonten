import { NavLink } from 'react-router-dom'

const items = [
  { to: '/', label: 'Beranda' },
  { to: '/brand', label: 'Brand DNA' },
  { to: '/buat', label: 'Buat Konten' },
  { to: '/jadwal', label: 'Jadwal 30 Hari' },
  { to: '/akun', label: 'Akun' },
]

export default function BottomNav() {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-stone-200 safe-bottom">
      <div className="max-w-md mx-auto grid grid-cols-5">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.to === '/'}
            className={({ isActive }) =>
              `py-2 text-[10px] text-center leading-tight ${isActive ? 'text-[#800020] font-semibold' : 'text-stone-500'}`
            }
          >
            {it.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}