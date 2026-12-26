import { useEffect } from 'react'
import { resolveEnvironmentMark } from '../lib/environment'

const mark = resolveEnvironmentMark(import.meta.env.VITE_SUPABASE_URL, window.location.hostname)

const TONES = { test: 'bg-amber-500 text-black', danger: 'bg-red-600 text-white' } as const

// Repère permanent hors production. `pointer-events-none` : ne bloque aucun clic.
export function EnvironmentBadge(): JSX.Element | null {
  useEffect(() => {
    if (!mark) return
    // Le titre est réécrit par la marque du cabinet : on remet le préfixe à chaque fois.
    const prefixTitle = (): void => {
      if (!document.title.startsWith(mark.titlePrefix)) document.title = mark.titlePrefix + document.title
    }
    prefixTitle()
    const observer = new MutationObserver(prefixTitle)
    observer.observe(document.head, { childList: true, subtree: true, characterData: true })
    return () => observer.disconnect()
  }, [])

  if (!mark) return null
  return (
    <div className="pointer-events-none fixed left-1/2 top-0 z-[100] -translate-x-1/2 print:hidden">
      <span className={`block rounded-b-md px-2.5 py-0.5 text-[11px] font-bold tracking-wide shadow ${TONES[mark.tone]}`}>
        {mark.label}
      </span>
    </div>
  )
}
