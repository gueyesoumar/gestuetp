import { useState, useCallback } from 'react'
import { invokeEdgeFunction } from '../../lib/invokeEdgeFunction'
import type { MissionKind } from '../../types/database.types'
import { repriseWarning, type RepriseOutcome } from './reprise/repriseOutcome'

export interface CreateMissionPayload {
  name: string
  description: string
  /** Chemin Comply : fiche client cabinet. */
  cabinet_client_id?: string
  /** Chemin Regul : organisation assujettie directe. */
  assujetti_org_id?: string
  framework_id: string
  lead_auditor_id: string
  associate_id: string
  start_date: string
  end_date: string
  member_ids: string[]
  kind?: MissionKind
  /** Contrôles retenus au périmètre (le complément est exclu côté serveur). */
  scope_control_ids?: string[]
  /** Template de parcours choisi (RFC 0009). Absent -> template is_default de l'org. */
  workflow_template_id?: string
  /** Surcharge du consentement IA (RFC 0012). null = hérite de la fiche client. */
  ai_consent_override?: boolean | null
  /** Surcharge de l'anonymisation IA (RFC 0012 P4). null = hérite de la fiche client. */
  ai_anonymize_override?: boolean | null
  /** Reprise d'une mission clôturée (L1) : revalidée côté serveur. */
  reprise_source_mission_id?: string
  reprise_mode?: 'full' | 'evidence'
}

export interface CreateMissionResult {
  ok: boolean
  error?: string
  /** Mission créée, mais reprise incomplète : à montrer à l'utilisateur. */
  warning?: string | null
}

interface UseCreateMissionResult {
  createMission: (payload: CreateMissionPayload) => Promise<CreateMissionResult>
  creating: boolean
}

export function useCreateMission(): UseCreateMissionResult {
  const [creating, setCreating] = useState(false)

  const createMission = useCallback(async (payload: CreateMissionPayload): Promise<CreateMissionResult> => {
    setCreating(true)
    const res = await invokeEdgeFunction<RepriseOutcome>('create-mission', payload as unknown as Record<string, unknown>)
    setCreating(false)
    if (!res.ok) {
      console.error('useCreateMission:', res.error)
      return { ok: false, error: res.error }
    }
    return { ok: true, warning: repriseWarning(res.data ?? {}) }
  }, [])

  return { createMission, creating }
}
