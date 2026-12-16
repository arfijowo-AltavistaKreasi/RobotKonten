import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export default function Header() {
  const user = (() => {
    try { return JSON.parse(localStorage.getItem('rk_user') || 'null') } catch { return null }
  })()

  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('rk_pwa_dismissed') === '1')

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const showInstall = !dismissed && !!deferred

  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-stone-200">
      <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2">
          <img src="/favicon.svg" alt="RobotKonten" className="w-8 h-8" />
          <div className="leading-tight">
            <div className="text-base font-bold bg-gradient-to-r from-[#5A0016] to-[#9B1134] bg-clip-text text-transparent">
              RobotKonten
            </div>
            <div className="text-[10px] text-stone-500">AI Social Media Content</div>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          {showInstall && (
            <div className="flex items-center gap-1 bg-[#F3E6EA] text-[#800020] rounded-full px-2 py-1">
              <button
                onClick={async () => {
                  if (!deferred) return
                  await deferred.prompt()
                  await deferred.userChoice
                  setDeferred(null)
                }}
                className="text-xs font-medium"
              >
                Install
              </button>
              <button
                onClick={() => { localStorage.setItem('rk_pwa_dismissed', '1'); setDismissed(true) }}
                className="text-xs opacity-70 px-1"
                aria-label="Tutup"
              >
                ×
              </button>
            </div>
          )}
          <Link
            to="/akun"
            className="text-sm font-medium px-3 py-1.5 rounded-xl bg-[#800020] text-white hover:bg-[#5A0016] transition"
          >
            {user ? (user.nama || 'Profil') : 'Masuk'}
          </Link>
        </div>
      </div>
    </header>
  )
}
