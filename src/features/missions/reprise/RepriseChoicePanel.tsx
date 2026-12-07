import { History } from 'lucide-react'
import { REPRISE_OPTIONS } from '../../../lib/constants'
import type { MissionReprise } from './useMissionReprise'

const fmt = (iso: string): string =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

/**
 * Choix de reprise à la création d'une mission (L1). Rend null si l'organisation n'a
 * jamais clôturé de mission sur cette entité et ce référentiel.
 */
export function RepriseChoicePanel({ reprise }: { reprise: MissionReprise }): JSX.Element | null {
  const { candidates, source, choice, setChoice } = reprise
  if (candidates.length === 0) return null

  return (
    <section aria-labelledby="reprise-title" className="overflow-hidden rounded-xl border border-gold-200 bg-white">
      <div className="flex items-start gap-3 bg-gold-50 px-4 py-3">
        <History size={18} className="mt-0.5 shrink-0 text-gold-600" aria-hidden="true" />
        <div>
          <h3 id="reprise-title" className="text-sm font-bold text-gray-900">Cette entité a déjà été évaluée par votre organisation sur ce référentiel</h3>
          <p className="mt-0.5 text-[12.5px] text-gray-600">Le travail précédent peut servir de point de départ. Chaque cotation reprise sera confirmée par l&apos;évaluateur.</p>
        </div>
      </div>

      <ul className="space-y-2 px-4 py-3">
        {candidates.map((c) => (
          <li key={c.mission_id}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 ${c.mission_id === source?.mission_id ? 'border border-gray-200' : 'border border-dashed border-gray-200 bg-gray-50'}`}>
            <div>
              <p className={`text-[13px] font-semibold ${c.eligible ? 'text-gray-900' : 'text-gray-500'}`}>{c.name}</p>
              <p className="text-[11.5px] text-gray-500">
                Clôturée le {fmt(c.closed_at)}{c.lead_auditor_name ? ` · Chef de mission : ${c.lead_auditor_name}` : ''}
                {!c.eligible && ' · hors délai de reprise'}
              </p>
            </div>
            {c.mission_id === source?.mission_id ? (
              <span className="rounded-full bg-forest-50 px-2.5 py-0.5 text-[11px] font-medium text-forest-900">
                {c.rated_count} cotation{c.rated_count > 1 ? 's' : ''} · {c.evidence_count} preuve{c.evidence_count > 1 ? 's' : ''}
              </span>
            ) : (
              <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-medium text-gray-500">Non reprise</span>
            )}
          </li>
        ))}
      </ul>

      {source ? (
        <fieldset className="px-4 pb-4">
          <legend className="pb-2 text-[13px] font-semibold text-gray-900">Que reprendre de « {source.name} » ?</legend>
          <div className="space-y-2">
            {REPRISE_OPTIONS.map((o) => (
              <label key={o.key}
                className={`flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 ${choice === o.key ? 'border-2 border-forest-700 bg-forest-50/50' : 'border border-gray-200'}`}>
                <input type="radio" name="reprise-mode" value={o.key} checked={choice === o.key}
                  onChange={() => setChoice(o.key)} className="mt-1 accent-forest-700" />
                <span>
                  <span className="block text-[13px] font-semibold text-gray-900">{o.label}</span>
                  <span className="block text-[12px] text-gray-600">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] text-gray-500">La reprise est tracée dans la piste d&apos;audit.</p>
        </fieldset>
      ) : (
        <p className="px-4 pb-4 text-[12px] text-gray-500">Aucune mission dans le délai de reprise de votre organisation : la mission partira de zéro.</p>
      )}
    </section>
  )
}
