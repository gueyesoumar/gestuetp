/** Cas particuliers : une permission précise, une donnée d'une autre entité, un secret. */
import { type Call, CRON_SECRET, type Persona } from './harness.ts'

interface Scenario {
  fn: string
  label: string
  persona: Partial<Persona>
  call: Call
  /** 'invalide' : l'appel est rejeté (400) sans aucune écriture. */
  want: 'refusé' | 'accepté' | 'invalide'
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
]
