import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import { supabase } from '../../../lib/supabase'

interface Summary {
  sourceName: string
  unchanged: number
  modified: number
  pending: number
}

/** Bandeau de revue (n°18 Lot 3c) : sur une mission de revue, rappelle la mission
 *  source et le décompte des contrôles tranchés (inchangés / modifiés / à trancher).
 *  Rend null hors reprise avec cotations (L1/L2). */
export function ReviewSummaryStrip({ missionId }: { missionId: string }): JSX.Element | null {
  const [summary, setSummary] = useState<Summary | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    const load = async (): Promise<void> => {
      // Source servie par get_reprise_source (membres de la mission, même absents de l'ancienne).
      const { data: srcRows, error: sErr } = await supabase
        .rpc('get_reprise_source', { p_mission_id: missionId }).abortSignal(ac.signal)
      if (ac.signal.aborted) return
      if (sErr) console.error('ReviewSummaryStrip source:', sErr.message)
      const src = srcRows?.[0]
      // Reprise « preuves seulement » : pas de cotations à trancher, pas de bandeau.
      if (!src || src.reprise_mode === 'evidence') { setSummary(null); return }

      // Décompte limité aux contrôles ayant une évaluation précédente (get_reprise_progress).
      const { data: progress, error: pErr } = await supabase
        .rpc('get_reprise_progress', { p_mission_id: missionId }).abortSignal(ac.signal)
      if (ac.signal.aborted) return
      if (pErr) console.error('ReviewSummaryStrip progress:', pErr.message)
      const p = progress?.[0]
      if (!p) { setSummary(null); return }
      setSummary({
        sourceName: src.same_framework ? src.name : `${src.name} (${src.framework_name})`,
        unchanged: p.unchanged, modified: p.modified, pending: p.pending,
      })
    }
    void load()
    return () => ac.abort()
  }, [missionId])

  if (!summary) return null
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-forest-200 bg-forest-50/50 px-7 py-2 text-[12.5px]">
      <span className="inline-flex items-center gap-1.5 font-semibold text-forest-900">
        <History size={14} /> Reprise de « {summary.sourceName} »
      </span>
      <span className="text-gray-600"><b className="text-forest-700">{summary.unchanged}</b> sans changement</span>
      <span className="text-gray-600"><b className="text-gold-600">{summary.modified}</b> modifié{summary.modified !== 1 ? 's' : ''}</span>
      <span className="text-gray-600"><b className="text-gray-700">{summary.pending}</b> à trancher</span>
    </div>
  )
}
