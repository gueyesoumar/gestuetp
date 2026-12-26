import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { validityStatus, VALIDITY_CLASS, VALIDITY_LABEL, type ValidityStatus } from '../missions/evidence-validity/validityStatus'
import { CarriedBadge } from '../missions/reprise/CarriedBadge'
import type { EntityEvidence } from './useEntityHistory'

const fmt = (iso: string): string => new Date(iso).toLocaleDateString('fr-FR')
const FILTERS: ReadonlyArray<ValidityStatus> = ['expired', 'soon', 'valid', 'none']

/** Registre des preuves de l'entité, dernière copie de chaque preuve, par validité (L4). */
export function EntityEvidenceRegister({ evidence, missionPath }: { evidence: EntityEvidence[]; missionPath: (id: string) => string }): JSX.Element {
  const [filter, setFilter] = useState<ValidityStatus | null>(null)
  const withStatus = useMemo(() => evidence.map((e) => ({ ...e, status: validityStatus(e.valid_until) })), [evidence])
  const counts = useMemo(() => {
    const c: Record<ValidityStatus, number> = { none: 0, valid: 0, soon: 0, expired: 0 }
    for (const e of withStatus) c[e.status] += 1
    return c
  }, [withStatus])
  const shown = filter ? withStatus.filter((e) => e.status === filter) : withStatus

  return (
    <div>
      <div className="flex flex-wrap gap-2 px-4 py-3" role="group" aria-label="Filtrer par validité">
        {FILTERS.map((s) => (
          <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(filter === s ? null : s)}
            className={`rounded-full px-3 py-1 text-[12px] font-semibold ${VALIDITY_CLASS[s]} ${filter === s ? 'ring-2 ring-forest-700' : ''}`}>
            {counts[s]} {VALIDITY_LABEL[s].toLowerCase()}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="px-4 pb-5 text-[13px] text-gray-500">Aucune preuve.</p>
      ) : (
        <ul className="divide-y divide-gray-100 border-t border-gray-100">
          {shown.map((e) => (
            <li key={e.document_id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-[12.5px]">
              <span className="min-w-0 flex-1 truncate font-medium text-gray-900">{e.file_name}</span>
              <CarriedBadge carried={e.carried} />
              <span className="text-[11.5px] text-gray-500">
                {e.control_code ? `${e.control_code} · ` : ''}
                <Link to={missionPath(e.mission_id)} className="text-forest-700 hover:text-forest-900">{e.mission_name}</Link>
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${VALIDITY_CLASS[e.status]}`}>
                {e.valid_until ? `${VALIDITY_LABEL[e.status]} · ${fmt(e.valid_until)}` : VALIDITY_LABEL[e.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
