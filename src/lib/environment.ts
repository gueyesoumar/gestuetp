// Repère d'environnement : dit à quelle base l'interface est RÉELLEMENT reliée
// (déduit de l'URL Supabase, pas de l'adresse du site). Rien en production.

const PRODUCTION_REF = 'jibblzpownddlodzmewj'
const TEST_REF = 'snayznxraupndrdmhbak'

export interface EnvironmentMark {
  label: string
  titlePrefix: string
  tone: 'test' | 'danger'
}

const isLocalHost = (h: string): boolean => /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/i.test(h)
const isTestHost = (h: string): boolean => /^test[.-]/i.test(h)

// `null` = pas de repère : production normale, ou instance dédiée d'un client.
export function resolveEnvironmentMark(supabaseUrl: string | undefined, hostname: string): EnvironmentMark | null {
  const place = isLocalHost(hostname) ? 'LOCAL' : 'TEST'
  if (supabaseUrl?.includes(PRODUCTION_REF)) {
    // Base réelle derrière une adresse qui ne devrait pas y être reliée.
    if (!isLocalHost(hostname) && !isTestHost(hostname)) return null
    return { label: `${place} · PRODUCTION`, titlePrefix: '[PROD !] ', tone: 'danger' }
  }
  if (supabaseUrl?.includes(TEST_REF)) return { label: `${place} · snayz`, titlePrefix: `[${place}] `, tone: 'test' }
  if (isLocalHost(hostname)) return { label: 'LOCAL', titlePrefix: '[LOCAL] ', tone: 'test' }
  return null
}
