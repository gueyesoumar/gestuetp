import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import type { Database, MissionRepriseMode } from '../../../types/database.types'

export type RepriseCandidate = Database['public']['Functions']['get_reprise_candidates']['Returns'][number]
export type RepriseChoice = MissionRepriseMode | 'none'

export interface MissionReprise {
  candidates: RepriseCandidate[]
  loading: boolean
  /** Mission reprise : la plus récente dans l'ancienneté maximale de l'organisation. */
  source: RepriseCandidate | null
  choice: RepriseChoice
  setChoice: (c: RepriseChoice) => void
  /** Champs à joindre au payload create-mission (vides si aucune reprise). */
  payload: { reprise_source_mission_id?: string; reprise_mode?: MissionRepriseMode }
}

/**
 * Reprise d'une mission précédente (L1) : missions clôturées de l'organisation sur la même
 * entité et le même référentiel. Le choix proposé par défaut est la reprise complète
 * (cotations à confirmer contrôle par contrôle, décision D1). Le serveur revalide tout.
 * L'état est indexé par la paire (entité, référentiel) : changer l'un réinitialise le choix.
 */
export function useMissionReprise(clientOrgId: string | null | undefined, frameworkId: string | null | undefined): MissionReprise {
  const key = clientOrgId && frameworkId ? `${clientOrgId}|${frameworkId}` : null
  const [result, setResult] = useState<{ key: string; rows: RepriseCandidate[] } | null>(null)
  const [picked, setPicked] = useState<{ key: string; choice: RepriseChoice } | null>(null)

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
      setResult({ key: k, rows: error ? [] : (data ?? []) })
    })()
    return () => ac.abort()
  }, [clientOrgId, frameworkId])

  const candidates = useMemo(() => (key && result?.key === key ? result.rows : []), [key, result])
  const loading = key !== null && result?.key !== key
  const source = useMemo(() => candidates.find((c) => c.eligible) ?? null, [candidates])
  const choice: RepriseChoice = key && picked?.key === key ? picked.choice : (source ? 'full' : 'none')
  const setChoice = useCallback((c: RepriseChoice) => { if (key) setPicked({ key, choice: c }) }, [key])
  const payload = useMemo(
    () => (source && choice !== 'none' ? { reprise_source_mission_id: source.mission_id, reprise_mode: choice } : {}),
    [source, choice],
  )

  return { candidates, loading, source, choice, setChoice, payload }
}
