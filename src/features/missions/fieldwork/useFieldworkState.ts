import { useState, useCallback } from 'react'
import { supabase } from '../../../lib/supabase'
import { invokeEdgeFunction } from '../../../lib/invokeEdgeFunction'
import type { AssessmentWithControl } from '../useAuditorAssessments'
import type { ControlFormValues, SaveControlForm } from './useControlForm'

interface FieldworkState {
  selectedId: string | null
  autoAdvance: boolean
  saving: boolean
  saveError: string | null
  selectControl: (id: string) => void
  toggleAutoAdvance: () => void
  saveAssessment: SaveControlForm
  submitAssessment: (id: string) => Promise<boolean>
  approveAssessment: (id: string, comment: string, stage?: string) => Promise<boolean>
  rejectAssessment: (id: string, comment: string, stage?: string) => Promise<boolean>
}

const AUTO_KEY = 'gestu:fieldwork-auto-advance'

function readStorage<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}

export function useFieldworkState(
  assessments: AssessmentWithControl[],
  refetch: () => void,
  patchLocal: (id: string, values: ControlFormValues) => void,
): FieldworkState {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => assessments.find((a) => a.status === 'draft')?.control_id ?? assessments[0]?.control_id ?? null
  )
  const [autoAdvance, setAutoAdvance] = useState(() => readStorage(AUTO_KEY, true))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const toggleAutoAdvance = useCallback(() => {
    setAutoAdvance((prev) => {
      const next = !prev
      localStorage.setItem(AUTO_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const selectControl = useCallback((id: string) => {
    setSelectedId(id)
    setSaveError(null)
  }, [])

  const advanceToNext = useCallback(() => {
    if (!autoAdvance) return
    const draftIds = assessments.filter((a) => a.status === 'draft').map((a) => a.control_id)
    const currentIdx = draftIds.indexOf(selectedId ?? '')
    const nextId = draftIds[currentIdx + 1] ?? draftIds[0]
    if (nextId && nextId !== selectedId) {
      setSelectedId(nextId)
    }
  }, [autoAdvance, assessments, selectedId])

  const saveAssessment = useCallback(async (id: string, data: ControlFormValues, opts?: { silent?: boolean }): Promise<boolean> => {
    const silent = opts?.silent === true
    if (!silent) {
      setSaving(true)
      setSaveError(null)
    }
    // Cast needed: Supabase generated types resolve to `never` for update on this table
    const { data: saved, error } = await (supabase
      .from('control_assessments') as unknown as { update: (v: Record<string, unknown>) => { eq: (col: string, val: string) => { select: (cols: string) => Promise<{ data: Array<{ id: string }> | null; error: { message: string } | null }> } } })
      .update({
        evidence_notes: data.evidence_notes || null,
        observations: data.observations || null,
        conformity_level: data.conformity_level || null,
      })
      .eq('id', id)
      .select('id')
    // Aucune ligne modifiée = contrôle soumis ou réaffecté entre-temps : la base ne renvoie pas d'erreur.
    const locked = !error && (saved ?? []).length === 0
    if (error || locked) {
      console.error('save assessment:', error?.message ?? 'contrôle non modifiable')
      if (!silent) {
        setSaveError(locked
          ? 'Ce contrôle n\u2019est plus modifiable. Rechargez la page.'
          : 'Erreur lors de l\u2019enregistrement.')
        setSaving(false)
      }
      return false
    }
    // Sans cela, revenir sur ce contrôle réafficherait (puis réenregistrerait) l'ancien verdict.
    patchLocal(id, data)
    if (!silent) {
      setSaving(false)
      refetch()
    }
    return true
  }, [refetch, patchLocal])

  const submitAssessment = useCallback(async (id: string, conformity_override_reason?: string | null): Promise<boolean> => {
    setSaving(true)
    setSaveError(null)
    const res = await invokeEdgeFunction('submit-assessment', {
      assessment_id: id,
      conformity_override_reason: conformity_override_reason ?? null,
    })
    if (!res.ok) {
      setSaveError(res.error ?? 'Erreur lors de la soumission.')
      setSaving(false)
      return false
    }
    setSaving(false)
    refetch()
    advanceToNext()
    return true
  }, [refetch, advanceToNext])

  // Validation routee via l'Edge Function review-assessment : c'est le serveur
  // qui determine le stage (lead/associate) et le newStatus selon le role du
  // reviewer et le statut courant - le client ne decide plus rien. Le parametre
  // `stage` est conserve pour compat de signature mais ignore (decide serveur).
  const approveAssessment = useCallback(async (id: string, comment: string, _stage?: string): Promise<boolean> => {
    setSaving(true)
    setSaveError(null)
    const res = await invokeEdgeFunction('review-assessment', {
      assessment_id: id,
      decision: 'approved',
      comment: comment || null,
    })
    if (!res.ok) {
      setSaveError(res.error ?? 'Erreur lors de la validation.')
      setSaving(false)
      return false
    }
    setSaving(false)
    refetch()
    return true
  }, [refetch])

  const rejectAssessment = useCallback(async (id: string, comment: string, _stage?: string): Promise<boolean> => {
    setSaving(true)
    setSaveError(null)
    const res = await invokeEdgeFunction('review-assessment', {
      assessment_id: id,
      decision: 'rejected',
      comment: comment || null,
    })
    if (!res.ok) {
      setSaveError(res.error ?? 'Erreur lors du rejet.')
      setSaving(false)
      return false
    }
    setSaving(false)
    refetch()
    return true
  }, [refetch])

  return {
    selectedId, autoAdvance, saving, saveError,
    selectControl, toggleAutoAdvance,
    saveAssessment, submitAssessment, approveAssessment, rejectAssessment,
  }
}
