import type { LinkedEval } from './repriseBaseline'

const REL_LABEL: Record<LinkedEval['relationship'], string> = { equivalent: 'Équivalent', partial: 'Partiel' }

interface Props {
  links: LinkedEval[]
  conformityLabel: (k: string | null) => string
}

/** Évaluations des contrôles reliés dans la mission reprise (autre référentiel, L2). */
export function LinkedEvalList({ links, conformityLabel }: Props): JSX.Element {
  return (
    <ul className="mt-2 space-y-1.5">
      {links.map((l) => (
        <li key={l.code} className="rounded-lg border border-gray-100 bg-white px-3 py-2 text-[12px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${l.relationship === 'equivalent' ? 'bg-forest-50 text-forest-900' : 'bg-gray-100 text-gray-600'}`}>
              {REL_LABEL[l.relationship]}
            </span>
            <span className="font-mono text-[11px] text-gray-500">{l.code}</span>
            <span className="min-w-0 flex-1 truncate text-gray-800">{l.name}</span>
            <b className="text-gray-900">{conformityLabel(l.conformityLevel)}</b>
          </div>
          {l.findings.length > 0 && (
            <p className="mt-1 text-[11.5px] text-gray-500">{l.findings.length} constat{l.findings.length > 1 ? 's' : ''} : {l.findings.map((f) => f.description).join(' • ')}</p>
          )}
        </li>
      ))}
    </ul>
  )
}
