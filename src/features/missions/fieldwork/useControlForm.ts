import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAutosave } from '../../../hooks/useAutosave'

export interface ControlFormValues {
  evidence_notes: string
  observations: string
  conformity_level: string | null
}

export type SaveControlForm = (id: string, data: ControlFormValues, opts?: { silent?: boolean }) => Promise<boolean>

interface ControlFormSource {
  id: string
  evidence_notes: string | null
  observations: string | null
  conformity_level: string | null
}

/**
 * Saisie d'un contrôle et sa sauvegarde automatique.
 * L'appelant DOIT recréer le composant à chaque contrôle (`key={assessment.id}`) : sinon la
 * saisie en attente d'un contrôle peut être enregistrée sur le suivant.
 */
export function useControlForm(assessment: ControlFormSource, onSave: SaveControlForm, readOnly: boolean) {
  const [observations, setObservations] = useState(assessment.observations ?? '')
  const [evidenceNotes, setEvidenceNotes] = useState(assessment.evidence_notes ?? '')
  const [conformityLevel, setConformityLevel] = useState<string | null>(assessment.conformity_level ?? null)

  const formData = useMemo<ControlFormValues>(() => ({
    evidence_notes: evidenceNotes, observations, conformity_level: conformityLevel,
  }), [evidenceNotes, observations, conformityLevel])

  const { status, lastSavedAt, flush } = useAutosave({
    value: formData,
    onSave: useCallback(
      (data: ControlFormValues) => onSave(assessment.id, data, { silent: true }),
      [assessment.id, onSave],
    ),
    disabled: readOnly,
  })

  // En quittant le contrôle, enregistrer la saisie en attente.
  const flushRef = useRef<() => void>(() => {})
  useEffect(() => {
    flushRef.current = readOnly ? () => {} : () => { void flush() }
  }, [flush, readOnly])
  useEffect(() => () => { flushRef.current() }, [])

  // En lecture seule, afficher la base. En saisie, l'écran fait foi : une sauvegarde qui se
  // termine ne remplace pas ce qui a été tapé entre-temps.
  const shown = readOnly
    ? { evidence_notes: assessment.evidence_notes ?? '', observations: assessment.observations ?? '', conformity_level: assessment.conformity_level }
    : formData

  return {
    observations: shown.observations,
    evidenceNotes: shown.evidence_notes,
    conformityLevel: shown.conformity_level,
    setObservations,
    setEvidenceNotes,
    setConformityLevel,
    formData,
    autosave: { status, lastSavedAt, flush },
  }
}
