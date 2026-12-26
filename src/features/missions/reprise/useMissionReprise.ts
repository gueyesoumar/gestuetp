import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import type { Database, MissionRepriseMode } from '../../../types/database.types'

export type RepriseCandidate = Database['public']['Functions']['get_reprise_candidates']['Returns'][number]
export type RepriseChoice = MissionRepriseMode | 'none'

export interface MissionReprise {
  candidates: RepriseCandidate[]
  loading: boolean
  /** La recherche a échoué : ne pas confondre avec « aucune mission à reprendre ». */
  failed: boolean
  retry: () => void
  /** Motif interdisant la création (recherche en cours, ou en échec sans choix explicite). */
  blockedReason: string | null
  /** Missions reprenables (dans l'ancienneté maximale de l'organisation). */
  eligible: RepriseCandidate[]
  /** Mission reprise retenue : choisie, sinon la première proposée par le serveur. */
  source: RepriseCandidate | null
  setSourceId: (id: string) => void
  choice: RepriseChoice
  setChoice: (c: RepriseChoice) => void
  /** Champs à joindre au payload create-mission (vides si aucune reprise). */
  payload: { reprise_source_mission_id?: string; reprise_mode?: MissionRepriseMode }
}

/**
 * Reprise d'une mission précédente : même référentiel (L1) ou autre référentiel relié par
 * les correspondances (L2). Le serveur ordonne : même référentiel d'abord, puis le plus
 * d'exigences reliées. Reprise complète proposée par défaut, toujours à confirmer contrôle
 * par contrôle (D1). L'état est indexé par la paire (entité, référentiel) : changer l'un
 * réinitialise les choix. Le serveur revalide tout à la création.
 */
export function useMissionReprise(clientOrgId: string | null | undefined, frameworkId: string | null | undefined): MissionReprise {
  const key = clientOrgId && frameworkId ? `${clientOrgId}|${frameworkId}` : null
  const [result, setResult] = useState<{ key: string; rows: RepriseCandidate[]; failed: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [picked, setPicked] = useState<{ key: string; choice?: RepriseChoice; sourceId?: string } | null>(null)

  useEffect(() => {
    if (!clientOrgId || !frameworkId) return
    const k = `${clientOrgId}|${frameworkId}`
    const ac = new AbortController()
    void (async () => {
      const { data, error } = await supabase
        .rpc('get_reprise_candidates', { p_client_org_id: clientOrgId, p_framework_id: frameworkId })
        .abortSignal(ac.signal)
      if (ac.signal.aborted) return
      if (error) console.error('useMissionReprise:', error.message)
      setResult({ key: k, rows: error ? [] : (data ?? []), failed: !!error })
    })()
    return () => ac.abort()
  }, [clientOrgId, frameworkId, attempt])

  const retry = useCallback(() => { setResult(null); setAttempt((n) => n + 1) }, [])
  const candidates = useMemo(() => (key && result?.key === key ? result.rows : []), [key, result])
  const loading = key !== null && result?.key !== key
  const failed = key !== null && result?.key === key && result.failed
  const mine = key && picked?.key === key ? picked : null
  const eligible = useMemo(() => candidates.filter((c) => c.eligible), [candidates])
  const source = useMemo(
    () => eligible.find((c) => c.mission_id === mine?.sourceId) ?? eligible[0] ?? null,
    [eligible, mine?.sourceId],
  )
  const choice: RepriseChoice = mine?.choice ?? (source ? 'full' : 'none')
  const setChoice = useCallback((c: RepriseChoice) => {
    if (key) setPicked((p) => ({ ...(p?.key === key ? p : {}), key, choice: c }))
  }, [key])
  const setSourceId = useCallback((id: string) => {
    if (key) setPicked((p) => ({ ...(p?.key === key ? p : {}), key, sourceId: id }))
  }, [key])
  const payload = useMemo(
    () => (source && choice !== 'none' ? { reprise_source_mission_id: source.mission_id, reprise_mode: choice } : {}),
    [source, choice],
  )

  const blockedReason = loading
    ? 'Recherche des missions précédentes en cours, patientez un instant.'
    : failed && mine?.choice !== 'none'
      ? 'La recherche des missions précédentes a échoué : réessayez ou choisissez de partir de zéro.'
      : null

  return { candidates, loading, failed, retry, blockedReason, eligible, source, setSourceId, choice, setChoice, payload }
}
