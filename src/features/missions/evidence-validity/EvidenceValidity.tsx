import { useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { useToast } from '../../../hooks/useToast'
import { validityStatus, VALIDITY_CLASS, VALIDITY_LABEL } from './validityStatus'

interface Props {
  documentId: string
  validUntil: string | null | undefined
  /** Date de dernière révision détectée par l'IA, en aide à la saisie. */
  revisedAt?: string | null
  readOnly?: boolean
}

const fmt = (iso: string): string => new Date(iso).toLocaleDateString('fr-FR')

/**
 * Validité d'une preuve (L3) : pastille de statut ; un clic ouvre la saisie de la date
 * de fin de validité (vide = sans échéance). Une preuve expirée n'est pas reprise dans
 * la mission suivante.
 */
export function EvidenceValidity({ documentId, validUntil, revisedAt, readOnly }: Props): JSX.Element {
  const toast = useToast()
  const [value, setValue] = useState(validUntil ?? '')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const status = validityStatus(value || null)
  const label = value && status !== 'none' ? `${VALIDITY_LABEL[status]} · ${fmt(value)}` : VALIDITY_LABEL[status]

  const save = async (next: string): Promise<void> => {
    setSaving(true)
    const { error } = await supabase.from('documents').update({ valid_until: next || null }).eq('id', documentId)
    setSaving(false)
    if (error) {
      console.error('EvidenceValidity:', error.message)
      toast.error('Enregistrement impossible')
      return
    }
    setValue(next)
    setEditing(false)
  }

  if (editing && !readOnly) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1">
        <label className="sr-only" htmlFor={`validity-${documentId}`}>Valide jusqu&apos;au</label>
        <input id={`validity-${documentId}`} type="date" defaultValue={value} disabled={saving} autoFocus
          onBlur={(e) => void save(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setEditing(false); if (e.key === 'Enter') void save(e.currentTarget.value) }}
          className="h-6 rounded border border-gray-200 px-1 text-[11px]" />
      </span>
    )
  }

  const title = [readOnly ? null : 'Modifier la date de fin de validité', revisedAt ? `Dernière révision détectée : ${fmt(revisedAt)}` : null]
    .filter(Boolean).join(' · ')
  return (
    <button type="button" disabled={readOnly} onClick={() => setEditing(true)} title={title || undefined}
      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold disabled:cursor-default ${VALIDITY_CLASS[status]}`}>
      {label}
    </button>
  )
}
