import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { ErrorAlert } from '../../components/ui/ErrorAlert'
import { useEntityHistory } from './useEntityHistory'
import { FrameworkHistoryTable } from './FrameworkHistoryTable'
import { EntityEvidenceRegister } from './EntityEvidenceRegister'

interface Props {
  clientOrgId: string | null | undefined
  /** Chemin d'une mission dans le module courant (Comply : /missions, Regul : /controles). */
  missionPath: (id: string) => string
}

/**
 * Historique de conformité d'une entité (L4) : missions par référentiel avec état de la
 * reprise, et preuves de l'entité avec leur validité. Commun Comply et Regul.
 */
export function EntityComplianceHistory({ clientOrgId, missionPath }: Props): JSX.Element {
  const { missions, evidence, loading, error } = useEntityHistory(clientOrgId)
  if (!clientOrgId) return <p className="text-[13px] text-gray-500">Entité non initialisée.</p>
  if (loading) return <LoadingSpinner />

  return (
    <div className="space-y-5">
      {error && <ErrorAlert message={error} />}
      <section aria-labelledby="eh-frameworks" className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-100 px-4 py-3">
          <h3 id="eh-frameworks" className="text-sm font-bold text-gray-900">Par référentiel</h3>
          <p className="text-[12px] text-gray-500">Missions de votre organisation sur cette entité. Une mission clôturée peut être reprise tant qu&apos;elle est dans le délai de reprise.</p>
        </div>
        <FrameworkHistoryTable missions={missions} missionPath={missionPath} />
      </section>
      <section aria-labelledby="eh-evidence" className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="px-4 pt-3">
          <h3 id="eh-evidence" className="text-sm font-bold text-gray-900">Preuves de l&apos;entité</h3>
          <p className="text-[12px] text-gray-500">Déposées une fois, reprises de mission en mission tant qu&apos;elles sont valides.</p>
        </div>
        <EntityEvidenceRegister evidence={evidence} missionPath={missionPath} />
      </section>
    </div>
  )
}
