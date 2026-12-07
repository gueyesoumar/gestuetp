import { Link } from 'react-router-dom'
import { MISSION_STATUS_LABELS } from '../missions/mission-constants'
import type { EntityMission } from './useEntityHistory'

const fmt = (iso: string | null): string => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '-')
const today = (): string => new Date().toISOString().slice(0, 10)

function RepriseCell({ m }: { m: EntityMission }): JSX.Element {
  if (m.reprise_source_name) {
    return (
      <div>
        <p className="text-gray-800">Reprise de « {m.reprise_source_name} »</p>
        <p className="text-[11px] text-gray-500">
          {m.reprise_mode === 'full'
            ? `${m.reprise_confirmed ?? 0} tranché${(m.reprise_confirmed ?? 0) > 1 ? 's' : ''} · ${m.reprise_pending ?? 0} à confirmer`
            : 'Preuves seulement'}
        </p>
      </div>
    )
  }
  if (m.reprise_until) {
    return m.reprise_until >= today()
      ? <span className="text-forest-700">Reprenable jusqu&apos;au {fmt(m.reprise_until)}</span>
      : <span className="text-gray-400">Hors délai de reprise</span>
  }
  return <span className="text-gray-400">-</span>
}

/** Missions de l'entité regroupées par référentiel, la plus récente en tête (L4). */
export function FrameworkHistoryTable({ missions, missionPath }: { missions: EntityMission[]; missionPath: (id: string) => string }): JSX.Element {
  if (missions.length === 0) {
    return <p className="px-4 py-6 text-center text-[13px] text-gray-500">Aucune mission de votre organisation sur cette entité.</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[12.5px]">
        <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-500">
          <tr>
            <th scope="col" className="px-4 py-2 font-semibold">Référentiel</th>
            <th scope="col" className="px-4 py-2 font-semibold">Mission</th>
            <th scope="col" className="px-4 py-2 font-semibold">Conformité</th>
            <th scope="col" className="px-4 py-2 font-semibold">Reprise</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {missions.map((m, i) => {
            const firstOfFramework = i === 0 || missions[i - 1].framework_id !== m.framework_id
            const closed = m.status === 'closure'
            return (
              <tr key={m.mission_id} className={firstOfFramework ? '' : 'text-gray-500'}>
                <td className="px-4 py-2.5 font-semibold text-gray-900">{firstOfFramework ? m.framework_name : ''}</td>
                <td className="px-4 py-2.5">
                  <Link to={missionPath(m.mission_id)} className="font-medium text-forest-700 hover:text-forest-900">{m.name}</Link>
                  <p className="text-[11px] text-gray-500">
                    {MISSION_STATUS_LABELS[m.status]} · {closed ? `clôturée le ${fmt(m.closed_at)}` : `lancée le ${fmt(m.started_on)}`}
                  </p>
                </td>
                <td className="px-4 py-2.5">
                  {m.score !== null ? <b className="text-gray-900">{m.score} %</b> : <span className="text-gray-400">-</span>}
                  <p className="text-[11px] text-gray-500">{closed ? `${m.rated_count} contrôles cotés` : `Provisoire, ${m.rated_count} cotés`}</p>
                </td>
                <td className="px-4 py-2.5"><RepriseCell m={m} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
