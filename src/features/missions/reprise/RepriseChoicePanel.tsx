import { History } from 'lucide-react'
import { REPRISE_OPTIONS } from '../../../lib/constants'
import { RepriseCandidateList } from './RepriseCandidateList'
import { RepriseSearchError } from './RepriseSearchError'
import type { MissionReprise } from './useMissionReprise'

/**
 * Choix de reprise à la création d'une mission (L1 même référentiel, L2 via
 * correspondances). Rend null si l'organisation n'a aucune mission clôturée
 * reprenable sur cette entité ; signale une recherche en cours ou en échec.
 */
export function RepriseChoicePanel({ reprise }: { reprise: MissionReprise }): JSX.Element | null {
  const { candidates, source, choice, setChoice } = reprise
  if (reprise.loading) return <p role="status" className="text-[12.5px] text-gray-500">Recherche des missions précédentes de cette entité</p>
  if (reprise.failed) return <RepriseSearchError reprise={reprise} />
  if (candidates.length === 0) return null

  return (
    <section aria-labelledby="reprise-title" className="overflow-hidden rounded-xl border border-gold-200 bg-white">
      <div className="flex items-start gap-3 bg-gold-50 px-4 py-3">
        <History size={18} className="mt-0.5 shrink-0 text-gold-600" aria-hidden="true" />
        <div>
          <h3 id="reprise-title" className="text-sm font-bold text-gray-900">Cette entité a déjà été évaluée par votre organisation</h3>
          <p className="mt-0.5 text-[12.5px] text-gray-600">Le travail précédent peut servir de point de départ. Chaque cotation reprise sera confirmée par l&apos;évaluateur.</p>
        </div>
      </div>

      <RepriseCandidateList reprise={reprise} />

      {source ? (
        <fieldset className="px-4 pb-4">
          <legend className="pb-2 text-[13px] font-semibold text-gray-900">Que reprendre de « {source.name} » ?</legend>
          {!source.same_framework && (
            <p className="mb-2 rounded-lg bg-gray-50 px-3 py-2 text-[12px] text-gray-600">
              Autre référentiel ({source.framework_name}) : seules les exigences équivalentes proposent une cotation. Les correspondances partielles sont indicatives, leur cotation reste à établir.
            </p>
          )}
          <div className="space-y-2">
            {REPRISE_OPTIONS.map((o) => (
              <label key={o.key}
                className={`flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 ${choice === o.key ? 'border-2 border-forest-700 bg-forest-50/50' : 'border border-gray-200'}`}>
                <input type="radio" name="reprise-mode" value={o.key} checked={choice === o.key}
                  onChange={() => setChoice(o.key)} className="mt-1 accent-forest-700" />
                <span>
                  <span className="block text-[13px] font-semibold text-gray-900">{o.label}</span>
                  <span className="block text-[12px] text-gray-600">{source.same_framework ? o.hint : o.crossHint}</span>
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
