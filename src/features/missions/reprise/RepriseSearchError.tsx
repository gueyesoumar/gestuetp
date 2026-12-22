import type { MissionReprise } from './useMissionReprise'

/** Recherche des missions précédentes en échec : réessayer, ou partir de zéro explicitement. */
export function RepriseSearchError({ reprise }: { reprise: MissionReprise }): JSX.Element {
  const fromScratch = reprise.choice === 'none' && reprise.blockedReason === null
  return (
    <section role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
      <p className="text-[13px] font-semibold text-red-700">Impossible de rechercher les missions précédentes de cette entité</p>
      <p className="mt-0.5 text-[12.5px] text-gray-600">Un travail réutilisable existe peut-être. Réessayez, ou confirmez que la mission part de zéro.</p>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <button type="button" onClick={reprise.retry}
          className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-[12.5px] font-semibold text-gray-700 hover:bg-gray-50">
          Réessayer
        </button>
        <label className="inline-flex items-center gap-2 text-[12.5px] text-gray-700">
          <input type="checkbox" checked={fromScratch} onChange={(e) => reprise.setChoice(e.target.checked ? 'none' : 'full')} className="accent-forest-700" />
          Partir de zéro
        </label>
      </div>
    </section>
  )
}
