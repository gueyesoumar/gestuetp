import type { Database, FindingClassification, FindingPriority } from '../../../../types/database.types'
import type { NewFindingInput } from '../findings/useAssessmentFindings'

export type BaselineRow = Database['public']['Functions']['get_reprise_baseline']['Returns'][number]
export type RepriseSource = Database['public']['Functions']['get_reprise_source']['Returns'][number]

/** Évaluation d'un contrôle relié de la mission reprise (L2), pour affichage. */
export interface LinkedEval {
  code: string
  name: string
  relationship: 'equivalent' | 'partial'
  conformityLevel: string | null
  findings: NewFindingInput[]
}

export interface PreviousEval {
  missionName: string
  closedAt: string | null
  sameFramework: boolean
  frameworkName: string
  /** Cotation proposée (à confirmer) : même contrôle, ou la plus sévère des équivalents. */
  conformityLevel: string | null
  observations: string | null
  findings: NewFindingInput[]
  /** Reprise en un clic possible : même contrôle, ou au moins une correspondance équivalente. */
  canReprise: boolean
  /** Contrôles reliés (autre référentiel uniquement). */
  links: LinkedEval[]
}

const CLASSIFICATIONS: readonly FindingClassification[] = ['major_nc', 'minor_nc', 'observation', 'strength']
const PRIORITIES: readonly FindingPriority[] = ['critical', 'high', 'medium', 'low']
// Du plus sévère au moins sévère ; N/A ne l'emporte que si rien d'autre n'est coté.
const SEVERITY = ['nc', 'pc', 'lc', 'c', 'na']

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)

/** Constats renvoyés en jsonb par get_reprise_baseline, validés champ par champ. */
export function parseFindings(raw: unknown): NewFindingInput[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((f: unknown): NewFindingInput[] => {
    if (typeof f !== 'object' || f === null) return []
    const o = f as Record<string, unknown>
    const classification = CLASSIFICATIONS.find((c) => c === o.classification)
    const description = str(o.description)
    if (!classification || !description) return []
    return [{
      classification, description, risk: str(o.risk), recommendation: str(o.recommendation),
      priority: PRIORITIES.find((p) => p === o.priority) ?? null,
    }]
  })
}

export function worstLevel(levels: Array<string | null>): string | null {
  const ranked = levels.filter((l): l is string => !!l && SEVERITY.includes(l))
  ranked.sort((a, b) => SEVERITY.indexOf(a) - SEVERITY.indexOf(b))
  return ranked[0] ?? null
}

export function buildPreviousEval(src: RepriseSource, rows: BaselineRow[]): PreviousEval | null {
  const head = { missionName: src.name, closedAt: src.closed_at, sameFramework: src.same_framework, frameworkName: src.framework_name }
  if (src.same_framework) {
    const same = rows.find((r) => r.relationship === 'same')
    if (!same) return null
    return {
      ...head, conformityLevel: same.conformity_level, observations: same.observations,
      findings: parseFindings(same.findings), canReprise: true, links: [],
    }
  }
  const links: LinkedEval[] = rows.flatMap((r) => r.relationship === 'same' ? [] : [{
    code: r.source_control_code, name: r.source_control_name, relationship: r.relationship,
    conformityLevel: r.conformity_level, findings: parseFindings(r.findings),
  }])
  if (links.length === 0) return null
  const equivalents = links.filter((l) => l.relationship === 'equivalent')
  const level = worstLevel(equivalents.map((l) => l.conformityLevel))
  return {
    ...head, conformityLevel: level, observations: null,
    findings: equivalents.flatMap((l) => l.findings),
    canReprise: level !== null, links,
  }
}
