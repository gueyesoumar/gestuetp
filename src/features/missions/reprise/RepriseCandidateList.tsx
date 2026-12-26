import type { MissionReprise, RepriseCandidate } from './useMissionReprise'

const fmt = (iso: string): string =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`

function Pill({ c, selected }: { c: RepriseCandidate; selected: boolean }): JSX.Element {
  if (!c.eligible) return <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-medium text-gray-500">Hors délai</span>
  const text = c.same_framework
    ? `${plural(c.rated_count, 'cotation')} · ${plural(c.evidence_count, 'preuve')}${c.expired_count > 0 ? ` dont ${c.expired_count} expirée${c.expired_count > 1 ? 's' : ''}` : ''}`
    : `${plural(c.linked_count, 'exigence')} reliée${c.linked_count > 1 ? 's' : ''}`
  return <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${selected ? 'bg-forest-50 text-forest-900' : 'bg-gray-100 text-gray-600'}`}>{text}</span>
}

/** Missions précédentes de l'entité : même référentiel ou référentiel relié (L1/L2). */
export function RepriseCandidateList({ reprise }: { reprise: MissionReprise }): JSX.Element {
  const { candidates, eligible, source, setSourceId } = reprise
  const selectable = eligible.length > 1

  return (
    <ul className="space-y-2 px-4 py-3" aria-label="Missions précédentes">
      {candidates.map((c) => {
        const selected = c.mission_id === source?.mission_id
        const body = (
          <>
            <div className="min-w-0 flex-1">
              <p className={`text-[13px] font-semibold ${c.eligible ? 'text-gray-900' : 'text-gray-500'}`}>{c.name}</p>
              <p className="text-[11.5px] text-gray-500">
                {c.same_framework ? 'Même référentiel' : `${c.framework_name} · via correspondance`}
                {` · clôturée le ${fmt(c.closed_at)}`}
                {c.lead_auditor_name ? ` · ${c.lead_auditor_name}` : ''}
              </p>
            </div>
            <Pill c={c} selected={selected} />
          </>
        )
        const frame = `flex items-center gap-3 rounded-lg px-3 py-2 ${selected ? 'border-2 border-forest-700' : c.eligible ? 'border border-gray-200' : 'border border-dashed border-gray-200 bg-gray-50'}`
        return (
          <li key={c.mission_id}>
            {selectable && c.eligible ? (
              <label className={`${frame} cursor-pointer`}>
                <input type="radio" name="reprise-source" value={c.mission_id} checked={selected}
                  onChange={() => setSourceId(c.mission_id)} className="accent-forest-700" />
                {body}
              </label>
            ) : (
              <div className={frame}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
