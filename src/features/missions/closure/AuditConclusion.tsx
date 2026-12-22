import { useState, useCallback } from 'react'
import { Lock, Save } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useToast } from '../../../hooks/useToast'

const OPTIONS = [
  { key: 'conformant', label: 'Conforme', color: 'border-green-500 bg-green-50 text-green-700' },
  { key: 'partially_conformant', label: 'Partiellement conforme', color: 'border-gold-500 bg-gold-50 text-gold-700' },
  { key: 'non_conformant', label: 'Non conforme', color: 'border-red-500 bg-red-50 text-red-700' },
] as const

interface Props {
  missionId: string
  initialConclusion: string | null
  initialComment: string | null
  isClosed: boolean
  /** Chef de mission ou associé (la base applique la même règle). */
  canEdit: boolean
  onSaved: () => void
}

/** Conclusion d'audit : saisie avant la clôture, ou une seule fois après si elle manquait, puis figée. */
export function AuditConclusion({ missionId, initialConclusion, initialComment, isClosed, canEdit, onSaved }: Props): JSX.Element {
  const toast = useToast()
  const [conclusion, setConclusion] = useState<string | null>(initialConclusion)
  const [comment, setComment] = useState(initialComment ?? '')
  const [recorded, setRecorded] = useState(initialConclusion !== null)
  const [saving, setSaving] = useState(false)
  const frozen = isClosed && recorded
  const readOnly = frozen || !canEdit

  const handleSave = useCallback(async () => {
    setSaving(true)
    const { data, error } = await supabase
      .from('missions')
      .update({ audit_conclusion: conclusion, audit_conclusion_comment: comment || null })
      .eq('id', missionId)
      .select('id')
    setSaving(false)
    if (error || (data ?? []).length === 0) {
      toast.error('Conclusion non enregistrée', error ?? 'AuditConclusion : aucune ligne modifiée')
      return
    }
    setRecorded(true)
    toast.success('Conclusion enregistrée')
    onSaved()
  }, [missionId, conclusion, comment, onSaved, toast])

  return (
    <div>
      <h4 className="text-sm font-bold text-gray-900 mb-1">Conclusion d&rsquo;audit</h4>
      <p className="text-xs text-gray-500 mb-3 flex items-center gap-1.5">
        {frozen ? <><Lock size={12} /> Figée depuis la clôture de la mission.</>
          : !canEdit ? 'Réservée au chef de mission et à l’associé.'
          : isClosed ? 'Mission clôturée sans conclusion : vous pouvez l’enregistrer une seule fois.'
          : 'Modifiable jusqu’à la clôture, puis figée.'}
      </p>
      <div className="flex gap-3 mb-4">
        {OPTIONS.map((opt) => (
          <button key={opt.key} type="button" onClick={() => setConclusion(opt.key)} disabled={readOnly} aria-pressed={conclusion === opt.key}
            className={`flex-1 py-3 border-2 rounded-xl text-[13px] font-semibold text-center transition-all disabled:cursor-default ${
              conclusion === opt.key ? `${opt.color} ring-2 ring-forest-200` : 'border-gray-200 text-gray-400 enabled:hover:border-gray-300'
            }`}>
            {opt.label}
          </button>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} readOnly={readOnly}
        aria-label="Commentaire de conclusion"
        placeholder={readOnly ? 'Aucun commentaire' : 'Commentaire de conclusion (optionnel)'}
        className="w-full px-4 py-3 border border-gray-200 rounded-xl text-[13px] text-gray-700 leading-relaxed outline-none focus:border-forest-500 focus:ring-2 focus:ring-forest-100 resize-y mb-3 read-only:bg-gray-50" />
      {!readOnly && (
        <button type="button" onClick={() => void handleSave()} disabled={saving || !conclusion}
          className="px-5 py-2.5 bg-forest-700 text-white rounded-lg text-[13px] font-semibold hover:bg-forest-900 disabled:opacity-50 transition-colors flex items-center gap-1.5">
          <Save size={14} /> {saving ? 'Enregistrement...' : 'Enregistrer la conclusion'}
        </button>
      )}
    </div>
  )
}
