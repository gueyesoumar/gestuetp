import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../../../../lib/supabase'
import { buildPreviousEval, type PreviousEval } from './repriseBaseline'

export type { PreviousEval } from './repriseBaseline'

interface Result {
  isReview: boolean
  loading: boolean
  previous: PreviousEval | null
  setDelta: (assessmentId: string, delta: 'unchanged' | 'modified') => Promise<boolean>
}

/**
 * Évaluation précédente d'un contrôle quand la mission en reprend une autre :
 * revue périodique (n°18), reprise même référentiel (L1) ou via correspondances (L2).
 * Servie par get_reprise_source / get_reprise_baseline (SECURITY DEFINER, membres de la
 * mission uniquement) : un membre absent de l'ancienne mission la voit aussi.
 * Mode « preuves seulement » ou mission ordinaire -> isReview=false.
 */
export function useReviewBaseline(missionId: string | null, controlId: string | null): Result {
  const key = missionId && controlId ? `${missionId}|${controlId}` : null
  const [state, setState] = useState<{ key: string; previous: PreviousEval | null } | null>(null)

  useEffect(() => {
    if (!missionId || !controlId) return
    const k = `${missionId}|${controlId}`
    const ac = new AbortController()

    const load = async (): Promise<void> => {
      const { data: srcRows, error: sErr } = await supabase
        .rpc('get_reprise_source', { p_mission_id: missionId }).abortSignal(ac.signal)
      if (ac.signal.aborted) return
      if (sErr) console.error('[useReviewBaseline] source:', sErr.message)
      const src = srcRows?.[0]
      if (sErr || !src || src.reprise_mode === 'evidence') { setState({ key: k, previous: null }); return }

      const { data: rows, error: bErr } = await supabase
        .rpc('get_reprise_baseline', { p_mission_id: missionId, p_control_id: controlId }).abortSignal(ac.signal)
      if (ac.signal.aborted) return
      if (bErr) console.error('[useReviewBaseline] baseline:', bErr.message)
      setState({ key: k, previous: bErr ? null : buildPreviousEval(src, rows ?? []) })
    }
    void load()
    return () => ac.abort()
  }, [missionId, controlId])

  const setDelta = useCallback(async (assessmentId: string, delta: 'unchanged' | 'modified'): Promise<boolean> => {
    const { error } = await supabase.from('control_assessments').update({ review_delta: delta }).eq('id', assessmentId)
    if (error) { console.error('[useReviewBaseline] setDelta:', error.message); return false }
    return true
  }, [])

  const current = key && state?.key === key ? state : null
  return { isReview: !!current?.previous, loading: key !== null && !current, previous: current?.previous ?? null, setDelta }
}
