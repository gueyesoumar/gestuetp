/** Bilan de reprise renvoyé par create-mission et launch-review (_shared/mission-reprise.ts). */
export interface CarryResult {
  copied: number
  failed: number
  skipped: number
  expired: number
  expired_manual: number
  aborted: boolean
}

export interface RepriseOutcome {
  carried?: CarryResult | null
  /** Le lien vers la mission précédente n'a pas pu être enregistré. */
  reprise_failed?: boolean
}

/** Ce que l'utilisateur doit savoir après une reprise incomplète ; null si tout est repris. */
export function repriseWarning({ carried, reprise_failed }: RepriseOutcome): string | null {
  if (reprise_failed) return 'La reprise n’a pas pu être enregistrée : la mission part de zéro.'
  if (!carried) return null
  if (carried.aborted) return 'Les preuves de la mission précédente n’ont pas pu être reprises : ajoutez-les à la main.'
  const parts: string[] = []
  const missing = carried.failed + carried.skipped
  if (missing === 1) parts.push('1 preuve n’a pas été copiée : ajoutez-la à la main.')
  if (missing > 1) parts.push(`${missing} preuves n’ont pas été copiées : ajoutez-les à la main.`)
  const manual = carried.expired_manual
  if (manual === 1) parts.push('1 preuve expirée ne sera pas redemandée automatiquement.')
  if (manual > 1) parts.push(`${manual} preuves expirées ne seront pas redemandées automatiquement.`)
  return parts.length > 0 ? parts.join(' ') : null
}
