import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { Database } from '../../types/database.types'

type Fns = Database['public']['Functions']
export type EntityMission = Fns['get_entity_compliance']['Returns'][number]
export type EntityEvidence = Fns['get_entity_evidence']['Returns'][number]

interface Result {
  missions: EntityMission[]
  evidence: EntityEvidence[]
  loading: boolean
  error: string | null
}

/**
 * Historique de conformité d'une entité (L4) : missions de l'organisation sur l'entité
 * et registre des preuves. Servi par des fonctions SECURITY DEFINER cloisonnées à
 * l'organisation de l'appelant et réservées au personnel habilité (vide sinon).
 */
export function useEntityHistory(clientOrgId: string | null | undefined): Result {
  const [state, setState] = useState<{ key: string; missions: EntityMission[]; evidence: EntityEvidence[]; error: string | null } | null>(null)

  useEffect(() => {
    if (!clientOrgId) return
    const ac = new AbortController()
    void (async () => {
      const [m, e] = await Promise.all([
        supabase.rpc('get_entity_compliance', { p_client_org_id: clientOrgId }).abortSignal(ac.signal),
        supabase.rpc('get_entity_evidence', { p_client_org_id: clientOrgId }).abortSignal(ac.signal),
      ])
      if (ac.signal.aborted) return
      if (m.error) console.error('useEntityHistory missions:', m.error.message)
      if (e.error) console.error('useEntityHistory evidence:', e.error.message)
      setState({
        key: clientOrgId,
        missions: m.data ?? [],
        evidence: e.data ?? [],
        error: m.error || e.error ? 'Impossible de charger l’historique de conformité.' : null,
      })
    })()
    return () => ac.abort()
  }, [clientOrgId])

  const current = clientOrgId && state?.key === clientOrgId ? state : null
  return {
    missions: current?.missions ?? [],
    evidence: current?.evidence ?? [],
    loading: !!clientOrgId && !current,
    error: current?.error ?? null,
  }
}
