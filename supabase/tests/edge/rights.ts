/**
 * Registre des droits attendus pour chaque Edge Function.
 *
 * Toute nouvelle fonction doit y figurer : sans déclaration, le test échoue. Chaque entrée
 * dit qui peut appeler la fonction, et fournit un appel assez complet pour atteindre
 * ses contrôles de droits.
 */
import type { Call, Persona } from './harness.ts'

export type Rule =
  /** Super-administration Gëstu. */
  | { access: 'platform'; call?: Call }
  /**
   * Compte connecté. `insider` : ce que peut faire un collègue sans permission et hors équipe.
   * `self` : n'agit que sur les données de l'appelant ou de son cabinet, sans rien viser d'autre.
   * `foreign` : appel visant une autre organisation, s'il diffère de `call`. `setup` : état des données.
   * `usedBy` : fonction du portail client.
   * `itemized` : répond 200 avec un refus par ligne, donc jugée sur l'absence d'écriture.
   */
  | { access: 'user'; insider: 'refused' | 'allowed'; client: 'refused' | 'allowed'; call?: Call; why?: string; self?: true; usedBy?: 'client'; itemized?: true; foreign?: Call; setup?: Partial<Persona> }
  /** Tâche planifiée, protégée par un secret. */
  | { access: 'cron' }
  /** Sans connexion : la raison est obligatoire. */
  | { access: 'public'; why: string }

const platform: Rule = { access: 'platform' }
const cron: Rule = { access: 'cron' }
const pub = (why: string): Rule => ({ access: 'public', why })
/** Exige une permission ou l'appartenance à l'équipe ; jamais un contact client. */
const right = (body?: Record<string, unknown>, more: { self?: true; foreign?: Call; setup?: Partial<Persona> } = {}): Rule =>
  ({ access: 'user', insider: 'refused', client: 'refused', call: body && { body }, ...more })
const OWN = { self: true } as const
/** Portail : seulement le contact client habilité sur la mission. */
const portal = (body: Record<string, unknown>): Rule & { access: 'user' } => ({ access: 'user', insider: 'refused', client: 'refused', usedBy: 'client', call: { body } })
/** Ouvert à tout membre du cabinet, avec la raison. */
const member = (why: string, call?: Call): Rule => ({ access: 'user', insider: 'allowed', client: 'refused', why, call })
/** N'agit que sur ce que l'appelant a créé. */
const own = (why: string): Rule => ({ access: 'user', insider: 'allowed', client: 'refused', self: true, why })

const orgChart = new FormData()
orgChart.append('mission_id', 'm')

export const RULES: Record<string, Rule> = {
  'admin-add-member': platform,
  'admin-cabinet': platform,
  'admin-cabinet-branding': platform,
  'admin-cabinet-domain': platform,
  'admin-create-cabinet': platform,
  'admin-delete-cabinet': platform,
  'admin-entitlement': platform,
  'admin-feature-flag-overrides': platform,
  'admin-feature-flags': platform,
  'admin-framework': platform,
  'admin-framework-ai-draft': platform,
  'admin-mapping-ai': platform,
  'admin-monitoring-stats': platform,
  'admin-plans': platform,
  'admin-question-controls': platform,
  'admin-reset-mfa': platform,
  'admin-set-org-engine': platform,
  'admin-stats': platform,
  'admin-update-organization': platform,
  'admin-user': platform,
  'admin-view-user': platform,
  'classify-controls': platform,
  'dispatch-draft-pr': platform,
  'dispatch-feasibility': platform,
  'dispatch-impact': platform,
  'run-agent': platform,
  'upload-cabinet-logo': platform,

  'connector-dispatch': cron,
  'evidence-reminders': cron,
  'review-reminders': cron,

  'csp-report': pub('le navigateur envoie ses rapports de sécurité sans session'),
  'email-preferences': pub('lien de désinscription, protégé par un jeton signé'),
  'feasibility-callback': pub('retour de GitHub Actions, protégé par un secret'),
  'request-password-reset': pub('mot de passe oublié : la réponse ne dit pas si le compte existe'),
  'resolve-tenant-by-hostname': pub('marque affichée avant la connexion'),
  'set-password-with-token': pub('premier mot de passe, protégé par un jeton à usage unique'),
  'fx-rate': pub('taux de change, aucune donnée de client'),

  'ai-policy-draft': right({ title: 't' }, OWN),
  'assign-controls': right({ mission_id: 'm', assignments: [{ control_id: 'k', auditor_id: 'v' }] }),
  'assign-role': right({ user_id: 'v', role_id: 'r' }),
  'client-review-assessment': { ...portal({ assessment_id: 'a', decision: 'approved' }), setup: { missionEntity: 'org', row: { status: 'client_review' } } },
  'close-cycle': right({ cycle_id: 'c' }),
  'close-mission': right(),
  'connector-github': right({ action: 'x' }, OWN),
  'connector-tenable': right({ action: 'x' }, OWN),
  'create-client': right({}, OWN),
  'create-mission': right({ name: 'n', cabinet_client_id: 'x', framework_id: 'f', lead_auditor_id: 'v', associate_id: 'w', start_date: '2026-01-01', end_date: '2026-02-01', member_ids: [] }),
  'create-vendor': right({}, OWN),
  'declare-incident': { access: 'user', insider: 'refused', client: 'allowed', why: "l'entité déclare ses propres incidents", call: { body: { action: 'declare', entity_id: 'ent', title: 't', category: 'autre', severity: 'faible' } } },
  'decline-evidence-request': portal({ evidence_request_id: 'e', action: 'decline', reason: 'inexistant', justification: 'motif suffisant' }),
  'delete-mission': right(),
  'generate-action-plan': right(),
  'invite-assujetti': right({ assujetti_org_id: 'ent', mission_id: 'm', contact_name: 'n', email: 'a@example.test' }),
  'invite-client': right({ cabinet_client_id: 'x', contact_name: 'n', email: 'a@example.test', mission_id: 'm', permission: 'viewer' }),
  'invite-member': right({ email: 'a@example.test', first_name: 'a', last_name: 'b', role_id: 'r', organization_id: 'org' }, { foreign: { body: { email: 'a@example.test', first_name: 'a', last_name: 'b', role_id: 'r', organization_id: 'autre' } } }),
  'invite-vendor-candidate': right({ relationship_id: 'x', contact_name: 'n', email: 'a@example.test' }),
  'issue-measure': right({ action: 'issue', entity_id: 'ent', measure_type: 'sanction', title: 't' }),
  'launch-questionnaire': right(),
  'launch-review': right(),
  'manage-campaign': right({ action: 'delete', campaign_id: '00000000-0000-4000-8000-000000000001' }),
  'manage-entity': right({ action: 'update', entity_id: 'ent', name: 'n' }),
  'manage-manual-action': right({ action: 'set-status', car_id: 'c', status: 'closed' }),
  'manage-member': right({ action: 'suspend', target_user_id: 'v' }),
  'manage-org-vocab': right({ action: 'x' }, OWN),
  'manage-team': right(),
  'probative-log': right({ action: 'verify' }, OWN),
  'probative-seal': right({ action: 'verify-seal', seq: 1, head_hash: 'h' }, OWN),
  'remind-client': right(),
  'request-evidence': right({ mission_id: 'm', evidence_catalog_ids: ['c'] }),
  'reset-user-password': right({ user_id: 'v', new_password: 'a' }),
  'respond-evidence-decline': right({ evidence_request_id: 'e', action: 'accept' }),
  'return-to-fieldwork': right(),
  'review-assessment': right({ assessment_id: 'a', decision: 'approved' }, { setup: { row: { auditor_id: 'autre' } } }),
  'send-to-client-review': right({ mission_id: 'm' }, { setup: { row: { kind: 'audit' } } }),
  'set-review-cadence': right({ organization_id: 'ent', framework_id: 'f' }),
  'submit-assessment': right(),
  'submit-assessments-bulk': { access: 'user', insider: 'refused', client: 'refused', itemized: true, call: { body: { assessment_ids: ['a'] } } },
  'update-cabinet-settings': right({}, OWN),
  'update-client': right(),
  'upload-org-logo': right({}, OWN),
  'verify-car': right({ car_id: 'c', action: 'accept' }),

  'ai-documents': member('analyse de documents du cabinet', { body: { action: 'upload', document_id: 'd' } }),
  'extract-document-metadata': member('analyse de documents du cabinet', { body: { document_id: 'd' } }),
  'extract-org-chart-actors': member('analyse de documents du cabinet', { form: orgChart }),
  'onboarding-assistant': { access: 'user', insider: 'allowed', client: 'refused', self: true, call: { body: { question: 'q' } }, why: "assistant d'aide, réservé au personnel" },
  'smart-analyse': member('suggestion pour un contrôle du cabinet', { body: { mission_id: 'm', control_code: 'k', control_name: 'n' } }),
  'smart-plan': member('suggestion pour une mission du cabinet'),
  'smart-questionnaire': member('suggestion pour une mission du cabinet', { body: { mission_id: 'm', questions: [{ id: 'q', code: 'q', text: 't' }] } }),
  'smart-risks': member('suggestion pour une mission du cabinet'),
  'suggest-custom-questions': member('suggestion pour une mission du cabinet', { body: { mission_id: 'm', framework_id: 'f', prompt: 'p' } }),
  'seed-demo-data': own('chaque membre crée sa propre démo'),
  'delete-demo-data': own('chaque membre supprime sa propre démo'),
  'set-password': { access: 'user', insider: 'allowed', client: 'allowed', self: true, call: { body: { password: 'a' } }, why: 'chacun change son propre mot de passe' },
}
