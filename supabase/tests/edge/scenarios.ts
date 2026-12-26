/** Cas particuliers : une permission précise, une donnée d'une autre entité, un secret. */
import { type Call, CRON_SECRET, type Persona } from './harness.ts'

interface Scenario {
  fn: string
  label: string
  persona: Partial<Persona>
  call: Call
  /** 'invalide' : l'appel est rejeté (400) sans aucune écriture. 'retenu' : rien n'est envoyé à l'IA, avec le motif `text`. */
  want: 'refusé' | 'accepté' | 'invalide' | 'retenu'
  text?: string
}

function orgChartFile(): FormData {
  const form = new FormData()
  form.append('mission_id', 'm')
  form.append('file', new File(['x'], 'o.pdf', { type: 'application/pdf' }))
  return form
}

const body = (b: Record<string, unknown>): Call => ({ body: b })
const issue = { action: 'issue', entity_id: 'ent', measure_type: 'sanction', title: 't' }
const declare = { action: 'declare', entity_id: 'ent', title: 't', category: 'autre', severity: 'faible' }
const incidentStatus = { action: 'set-status', incident_id: 'i', status: 'triage' }
const sealCheck = { action: 'verify-seal', seq: 1, head_hash: 'h' }

/** Une seule permission donnée, puis toutes les autres familles : la bonne ouvre, la voisine non. */
const pair = (fn: string, good: string, wrong: string, b: Record<string, unknown>): Scenario[] => [
  { fn, label: `avec ${good}`, persona: { perms: [good] }, call: body(b), want: 'accepté' },
  { fn, label: `avec ${wrong} seulement`, persona: { perms: [wrong] }, call: body(b), want: 'refusé' },
]

const aiCalls: [string, Call][] = [
  ['smart-analyse', body({ mission_id: 'm', control_code: 'k', control_name: 'n' })],
  ['smart-plan', body({ mission_id: 'm' })],
  ['smart-risks', body({ mission_id: 'm' })],
  ['smart-questionnaire', body({ mission_id: 'm', questions: [{ code: 'q', label: 't' }] })],
  ['suggest-custom-questions', body({ mission_id: 'm', framework_id: 'f', prompt: 'p' })],
  ['ai-documents', body({ action: 'analyze', file_ids: ['i'], prompt: 'p', mission_id: 'm' })],
  ['extract-org-chart-actors', { form: orgChartFile() }],
]
/** Ces deux fonctions répondent par une phrase, les autres par un motif. */
const aiChats: [string, Call][] = [['ai-policy-draft', body({ title: 't' })], ['onboarding-assistant', body({ question: 'q' })]]
/** Données assez complètes pour que chaque fonction arrive jusqu'à l'appel à l'IA. */
const staff: Partial<Persona> = {
  team: true, perms: ['*'],
  row: {
    anthropic_file_id: 'i', ai_extracted_at: '2026-01-01', file_name: 'a.pdf', file_path: 'p/a.pdf', mime_type: 'application/pdf',
    code: 'c', name: 'n', title: 't', question_code: 'q', response: { value: 'oui' }, user: { id: 'u', first_name: 'a', last_name: 'b' },
  },
}

/** Budget atteint, limite horaire, budget illisible, IA coupée : rien ne part vers l'IA. */
const aiLimits: Scenario[] = [
  ...aiCalls.flatMap(([fn, call]): Scenario[] => [
    { fn, label: 'budget atteint', persona: { ...staff, aiGate: 'budget_reached' }, call, want: 'retenu', text: 'ai_budget_reached' },
    { fn, label: 'limite horaire', persona: { ...staff, aiGate: 'rate_limited' }, call, want: 'retenu', text: 'ai_rate_limited' },
    { fn, label: 'budget illisible', persona: { ...staff, aiGate: '' }, call, want: 'retenu', text: 'ai_limit_unavailable' },
    { fn, label: 'IA coupée', persona: { ...staff, row: { ...staff.row, ai_analysis_enabled: false } }, call, want: 'retenu', text: 'cabinet_ai_disabled' },
  ]),
  ...aiChats.flatMap(([fn, call]): Scenario[] => [
    { fn, label: 'budget atteint', persona: { ...staff, aiGate: 'budget_reached' }, call, want: 'retenu', text: 'budget' },
    { fn, label: 'budget illisible', persona: { ...staff, aiGate: '' }, call, want: 'retenu', text: 'indisponible' },
    { fn, label: 'IA coupée', persona: { ...staff, row: { ai_analysis_enabled: false } }, call, want: 'retenu', text: 'désactivée' },
  ]),
  { fn: 'extract-document-metadata', label: 'budget atteint', persona: { ...staff, aiGate: 'budget_reached', row: { ...staff.row, ai_extracted_at: null } }, call: body({ document_id: 'd' }), want: 'retenu', text: 'ai_budget_reached' },
]

export const SCENARIOS: Scenario[] = [
  ...pair('issue-measure', 'can_issue_measures', 'can_handle_incidents', issue),
  ...pair('manage-manual-action', 'can_handle_incidents', 'can_issue_measures', { action: 'set-status', car_id: 'c', status: 'closed' }),
  ...pair('declare-incident', 'can_handle_incidents', 'can_issue_measures', incidentStatus),
  ...pair('probative-log', 'can_view_audit_trail', 'can_issue_measures', { action: 'verify' }),
  ...pair('probative-seal', 'can_view_audit_trail', 'can_issue_measures', sealCheck),
  ...pair('connector-github', 'can_edit_organization', 'can_manage_roles', { action: 'x' }),
  ...pair('connector-tenable', 'can_edit_organization', 'can_manage_roles', { action: 'x' }),
  ...pair('ai-policy-draft', 'can_manage_policies', 'can_manage_risks', { title: 't' }),
  { fn: 'probative-seal', label: 'sceau lancé à la main', persona: { perms: ['*'] }, call: body({ action: 'seal' }), want: 'refusé' },
  { fn: 'probative-seal', label: 'sceau planifié', persona: {}, call: { anonymous: true, body: {}, headers: { 'x-cron-secret': CRON_SECRET } }, want: 'accepté' },
  { fn: 'feasibility-callback', label: 'mauvais secret', persona: {}, call: { anonymous: true, body: {}, headers: { 'x-callback-secret': 'faux' } }, want: 'refusé' },
  ...['request-evidence', 'launch-questionnaire', 'respond-evidence-decline'].flatMap((fn): Scenario[] => {
    const call = body({ mission_id: 'm', evidence_catalog_ids: ['c'], evidence_request_id: 'e', action: 'accept' })
    return [
      { fn, label: 'toutes les permissions, hors équipe', persona: { perms: ['*'] }, call, want: 'refusé' },
      { fn, label: 'équipe, sans permission', persona: { team: true }, call, want: 'accepté' },
    ]
  }),
  { fn: 'issue-measure', label: "mission d'une autre entité", persona: { perms: ['*'], missionEntity: 'autre' }, call: body({ ...issue, mission_id: 'm' }), want: 'invalide' },
  { fn: 'declare-incident', label: "mission d'une autre entité", persona: { role: 'client', team: true, missionEntity: 'autre' }, call: body({ ...declare, mission_id: 'm' }), want: 'invalide' },
  { fn: 'probative-log', label: 'écriture libre', persona: { perms: ['*'] }, call: body({ action: 'append', action_type: 'x' }), want: 'invalide' },
  { fn: 'smart-analyse', label: 'contact client, sans mission', persona: { role: 'client' }, call: body({ control_code: 'k', control_name: 'n' }), want: 'refusé' },
  { fn: 'suggest-custom-questions', label: 'contact client, sans mission', persona: { role: 'client' }, call: body({ framework_id: 'f', prompt: 'p' }), want: 'refusé' },
  { fn: 'smart-analyse', label: 'sans mission', persona: staff, call: body({ control_code: 'k', control_name: 'n' }), want: 'invalide' },
  { fn: 'suggest-custom-questions', label: 'sans mission', persona: staff, call: body({ framework_id: 'f', prompt: 'p' }), want: 'invalide' },
  ...['delete', 'analyze'].map((action): Scenario => (
    { fn: 'ai-documents', label: `hors équipe, ${action}`, persona: { perms: ['*'], row: { anthropic_file_id: 'i' } }, call: body({ action, document_id: 'd', file_ids: ['i'], prompt: 'p' }), want: 'refusé' })),
  ...aiLimits,
]
