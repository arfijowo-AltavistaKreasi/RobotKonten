import { useEffect, useState } from 'react'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export default function InstallPwaBanner() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  if (hidden || !deferred) return null

  return (
    <div className="fixed bottom-16 inset-x-0 z-20 px-4">
      <div className="max-w-md mx-auto bg-[#800020] text-white rounded-2xl p-3 flex items-center justify-between shadow-lg">
        <div className="text-sm">Install aplikasi RobotKonten</div>
        <div className="flex gap-2">
          <button
            onClick={async () => {
              await deferred.prompt()
              await deferred.userChoice
              setDeferred(null)
            }}
            className="bg-white text-[#800020] text-xs font-semibold px-3 py-1.5 rounded-xl"
          >
            Install
          </button>
          <button onClick={() => setHidden(true)} className="text-xs opacity-80 px-2">
            Tutup
          </button>
        </div>
      </div>
    </div>
  )
}