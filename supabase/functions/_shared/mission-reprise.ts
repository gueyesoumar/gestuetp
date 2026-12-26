import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { createEvidenceRequests } from './evidence-requests.ts'

/**
 * Reprise d'une mission précédente (L1 même référentiel, L2 via correspondances ;
 * migrations 00375-00376). Partagé par create-mission et launch-review.
 */

export type RepriseMode = 'full' | 'evidence'

export function parseRepriseMode(v: unknown): RepriseMode | null {
  return v === 'full' || v === 'evidence' ? v : null
}

interface SourceCheck {
  sourceMissionId: string
  cabinetId: string
  clientOrgId: string
}

/**
 * Revalide côté serveur la mission source choisie par le client : même organisation
 * auditrice et même entité (D2), clôturée, non démo, dans l'ancienneté maximale de
 * l'organisation (D3). Le référentiel peut différer (L2) : seules les correspondances
 * equivalent/partial serviront alors. Retourne un message d'erreur ou null.
 */
export async function checkRepriseSource(admin: SupabaseClient, c: SourceCheck): Promise<string | null> {
  const { data: src, error } = await admin
    .from('missions')
    .select('id, cabinet_id, client_id, status, is_active, is_demo, closed_at')
    .eq('id', c.sourceMissionId)
    .maybeSingle()
  if (error) { console.error('[mission-reprise] source:', error.message); return 'Mission à reprendre introuvable' }
  if (!src) return 'Mission à reprendre introuvable'
  if (src.cabinet_id !== c.cabinetId || src.client_id !== c.clientOrgId) {
    return 'Mission à reprendre non éligible (organisation ou entité différente)'
  }
  if (src.status !== 'closure' || !src.is_active || src.is_demo) return 'Seule une mission clôturée peut être reprise'

  const { data: org } = await admin.from('organizations').select('reprise_max_age_months').eq('id', c.cabinetId).maybeSingle()
  const months = Number((org as { reprise_max_age_months?: number } | null)?.reprise_max_age_months ?? 12)
  const limit = new Date()
  limit.setUTCMonth(limit.getUTCMonth() - months)
  if (!src.closed_at || new Date(src.closed_at as string) < limit) return `Mission à reprendre trop ancienne (plus de ${months} mois)`
  return null
}

interface SourceDoc {
  id: string
  file_name: string
  file_path: string
  file_size: number | null
  mime_type: string | null
  description: string | null
  control_id: string | null
  evidence_item_id: string | null
  uploaded_by: string
  ai_sensitivity: string | null
  ai_pii_count: number | null
  ai_financial_count: number | null
  ai_secret_count: number | null
  ai_exposure_at: string | null
  ai_detected_categories: unknown
  valid_until: string | null
  assessment: { control_id: string } | null
}

/** Une copie à faire : un document source vers un contrôle de la nouvelle mission. */
interface CarryJob {
  doc: SourceDoc
  controlId: string | null
  evidenceItemId: string | null
  description: string | null
}

const MAX_CARRIED = 500
const BATCH = 8
/** Au-delà, la copie s'arrête proprement : la réponse doit partir avant la limite de durée de la fonction. */
const COPY_BUDGET_MS = 90_000
const isCadrage = (d: string | null): boolean => (d ?? '').startsWith('[CADRAGE:')

export interface CarryResult {
  copied: number
  /** Copies en échec. */
  failed: number
  /** Copies non tentées (plafond ou temps imparti atteint). */
  skipped: number
  /** Preuves expirées, non reprises. */
  expired: number
  /** Parmi elles, preuves utiles à la mission que rien ne redemandera automatiquement. */
  expired_manual: number
  /** Lecture préalable impossible : aucune preuve n'a pu être reprise. */
  aborted: boolean
}

export const CARRY_ABORTED: CarryResult = { copied: 0, failed: 0, skipped: 0, expired: 0, expired_manual: 0, aborted: true }

async function frameworkControlIds(admin: SupabaseClient, frameworkId: string): Promise<Set<string>> {
  const { data, error } = await admin.from('controls').select('id, domains!inner(framework_id)').eq('domains.framework_id', frameworkId)
  if (error) throw new Error(`controls: ${error.message}`)
  return new Set(((data ?? []) as Array<{ id: string }>).map((c) => c.id))
}

/**
 * Même référentiel (L1) : chaque preuve garde son contrôle, sa preuve canonique et son
 * étiquette de cadrage, sauf si son contrôle est exclu du nouveau périmètre.
 */
function sameFrameworkJobs(docs: SourceDoc[], excluded: Set<string>): CarryJob[] {
  return docs
    .map((d) => ({ doc: d, controlId: d.control_id ?? d.assessment?.control_id ?? null, evidenceItemId: d.evidence_item_id, description: d.description }))
    .filter((j) => !(j.controlId && excluded.has(j.controlId)))
}

/**
 * Autre référentiel (L2) : une preuve suit les correspondances equivalent/partial de ses
 * contrôles d'origine vers les contrôles retenus de la nouvelle mission, une copie par
 * contrôle cible. Les preuves canoniques et étiquettes de cadrage sont propres au
 * référentiel d'origine : elles ne sont pas reportées.
 */
async function crosswalkJobs(admin: SupabaseClient, docs: SourceDoc[], targets: Set<string>): Promise<CarryJob[]> {
  const itemIds = [...new Set(docs.filter((d) => !d.control_id && !d.assessment && d.evidence_item_id).map((d) => d.evidence_item_id as string))]
  const controlsOfItem = new Map<string, string[]>()
  if (itemIds.length > 0) {
    const { data, error } = await admin.from('evidence_catalog').select('control_id, evidence_item_id').in('evidence_item_id', itemIds)
    if (error) throw new Error(`evidence_catalog: ${error.message}`)
    for (const r of (data ?? []) as Array<{ control_id: string; evidence_item_id: string }>) {
      controlsOfItem.set(r.evidence_item_id, [...(controlsOfItem.get(r.evidence_item_id) ?? []), r.control_id])
    }
  }
  const sourcesOf = (d: SourceDoc): string[] => {
    const direct = d.control_id ?? d.assessment?.control_id ?? null
    return direct ? [direct] : (d.evidence_item_id ? controlsOfItem.get(d.evidence_item_id) ?? [] : [])
  }

  const sourceIds = [...new Set(docs.flatMap(sourcesOf))]
  if (sourceIds.length === 0 || targets.size === 0) return []
  const { data: maps, error } = await admin.rpc('get_control_mappings_among', { p_control_ids: [...sourceIds, ...targets] })
  if (error) throw new Error(`mappings: ${error.message}`)
  const linked = new Map<string, Set<string>>()
  const link = (from: string, to: string): void => {
    if (!targets.has(to)) return
    linked.set(from, (linked.get(from) ?? new Set()).add(to))
  }
  for (const m of (maps ?? []) as Array<{ source_control_id: string; target_control_id: string; relationship: string }>) {
    if (m.relationship !== 'equivalent' && m.relationship !== 'partial') continue
    link(m.source_control_id, m.target_control_id)
    link(m.target_control_id, m.source_control_id)
  }

  const jobs: CarryJob[] = []
  for (const d of docs) {
    const targetIds = new Set(sourcesOf(d).flatMap((s) => [...(linked.get(s) ?? [])]))
    for (const t of targetIds) {
      jobs.push({ doc: d, controlId: t, evidenceItemId: null, description: isCadrage(d.description) ? null : d.description })
    }
  }
  return jobs
}

/**
 * Demande la mise à jour des preuves expirées de la mission reprise (L3). Appelée au
 * DÉMARRAGE de la mission (envoi du questionnaire, ou affectation des contrôles), jamais à
 * sa création : evidence-reminders relance l'entité par e-mail dès J+3. Même référentiel
 * uniquement (une preuve canonique est propre à son référentiel), contrôles retenus
 * uniquement. Une demande déjà présente n'est jamais recréée ni remise en attente.
 * Non bloquant. Retourne le nombre de demandes créées.
 */
export async function requestExpiredEvidence(admin: SupabaseClient, missionId: string, requestedBy: string): Promise<number> {
  const fail = (step: string, message: string): number => { console.error(`[mission-reprise] expired ${step}:`, message); return 0 }

  const { data: mission, error: mErr } = await admin.from('missions')
    .select('framework_id, cabinet_id, review_of_mission_id').eq('id', missionId).maybeSingle()
  if (mErr) return fail('mission', mErr.message)
  if (!mission?.review_of_mission_id) return 0
  const { data: src, error: sErr } = await admin.from('missions')
    .select('id').eq('id', mission.review_of_mission_id)
    .eq('cabinet_id', mission.cabinet_id).eq('framework_id', mission.framework_id).maybeSingle()
  if (sErr) return fail('source', sErr.message)
  if (!src) return 0

  const today = new Date().toISOString().slice(0, 10)
  const [old, current, requests, exclusions] = await Promise.all([
    admin.from('documents').select('evidence_item_id').eq('mission_id', src.id).lt('valid_until', today).not('evidence_item_id', 'is', null),
    admin.from('documents').select('evidence_item_id').eq('mission_id', missionId).not('evidence_item_id', 'is', null).or(`valid_until.is.null,valid_until.gte.${today}`),
    admin.from('mission_evidence_requests').select('evidence_item_id, evidence_catalog_id').eq('mission_id', missionId),
    admin.from('mission_exclusions').select('control_id').eq('mission_id', missionId),
  ])
  const readErr = old.error ?? current.error ?? requests.error ?? exclusions.error
  if (readErr) return fail('read', readErr.message)

  const itemsOf = (rows: Array<{ evidence_item_id: string | null }> | null): string[] =>
    (rows ?? []).map((r) => r.evidence_item_id).filter((x): x is string => !!x)
  const settled = new Set([...itemsOf(current.data), ...itemsOf(requests.data)])
  const itemIds = [...new Set(itemsOf(old.data))].filter((id) => !settled.has(id))
  if (itemIds.length === 0) return 0

  const { data: catalog, error: cErr } = await admin.from('evidence_catalog').select('id, control_id').in('evidence_item_id', itemIds)
  if (cErr) return fail('catalog', cErr.message)
  const excluded = new Set(((exclusions.data ?? []) as Array<{ control_id: string }>).map((e) => e.control_id))
  const requested = new Set(((requests.data ?? []) as Array<{ evidence_catalog_id: string | null }>).map((r) => r.evidence_catalog_id))
  const ids = ((catalog ?? []) as Array<{ id: string; control_id: string }>)
    .filter((r) => !excluded.has(r.control_id) && !requested.has(r.id)).map((r) => r.id)
  return (await createEvidenceRequests(admin, missionId, ids, requestedBy)) ?? 0
}

/**
 * Copie les preuves de la mission source dans la nouvelle mission : fichier copié sous
 * missions/<nouvelle mission>/ (stockage cloisonné par mission, cf. 00169), puis ligne
 * documents avec carried_from_document_id et la même validité. Les preuves expirées ne
 * sont pas reprises (L3). Non bloquant : un échec est compté, pas levé. À appeler EN
 * DERNIER : la copie peut être longue, la mission doit déjà être complète par ailleurs.
 */
export async function carryEvidence(admin: SupabaseClient, sourceMissionId: string, newMissionId: string): Promise<CarryResult> {
  try {
    return await copyEvidence(admin, sourceMissionId, newMissionId)
  } catch (err) {
    console.error('[mission-reprise] carry:', err instanceof Error ? err.message : String(err))
    return { ...CARRY_ABORTED }
  }
}

async function copyEvidence(admin: SupabaseClient, sourceMissionId: string, newMissionId: string): Promise<CarryResult> {
  const deadline = Date.now() + COPY_BUDGET_MS
  const result: CarryResult = { copied: 0, failed: 0, skipped: 0, expired: 0, expired_manual: 0, aborted: false }

  const { data: pair, error: pairErr } = await admin.from('missions').select('id, framework_id').in('id', [sourceMissionId, newMissionId])
  if (pairErr) throw new Error(`missions: ${pairErr.message}`)
  const fwOf = new Map(((pair ?? []) as Array<{ id: string; framework_id: string }>).map((m) => [m.id, m.framework_id]))
  const sourceFw = fwOf.get(sourceMissionId)
  const targetFw = fwOf.get(newMissionId)
  if (!sourceFw || !targetFw) throw new Error('missions: référentiel introuvable')

  const { data: excl, error: exclErr } = await admin.from('mission_exclusions').select('control_id').eq('mission_id', newMissionId)
  if (exclErr) throw new Error(`mission_exclusions: ${exclErr.message}`)
  const excluded = new Set(((excl ?? []) as Array<{ control_id: string }>).map((e) => e.control_id))

  const { data, error, count } = await admin
    .from('documents')
    .select('id, file_name, file_path, file_size, mime_type, description, control_id, evidence_item_id, uploaded_by, ai_sensitivity, ai_pii_count, ai_financial_count, ai_secret_count, ai_exposure_at, ai_detected_categories, valid_until, assessment:control_assessments(control_id)', { count: 'exact' })
    .eq('mission_id', sourceMissionId)
    .or('assessment_id.not.is.null,control_id.not.is.null,evidence_item_id.not.is.null,description.like.[CADRAGE:*')
    .order('created_at', { ascending: true })
    .limit(MAX_CARRIED)
  if (error) throw new Error(`documents: ${error.message}`)

  const prefix = `missions/${sourceMissionId}/`
  const today = new Date().toISOString().slice(0, 10)
  const all = ((data ?? []) as unknown as SourceDoc[]).filter((d) => d.file_path.startsWith(prefix))
  const expired = all.filter((d) => d.valid_until !== null && d.valid_until < today)
  const docs = all.filter((d) => !(d.valid_until !== null && d.valid_until < today))
  result.expired = expired.length

  let jobs: CarryJob[]
  if (sourceFw === targetFw) {
    jobs = sameFrameworkJobs(docs, excluded)
    // Une preuve canonique sera redemandée au démarrage (requestExpiredEvidence), pas les autres.
    result.expired_manual = new Set(sameFrameworkJobs(expired, excluded).map((j) => j.doc).filter((d) => !d.evidence_item_id)).size
  } else {
    const targets = await frameworkControlIds(admin, targetFw)
    for (const id of excluded) targets.delete(id)
    jobs = await crosswalkJobs(admin, docs, targets)
    result.expired_manual = new Set((await crosswalkJobs(admin, expired, targets)).map((j) => j.doc)).size
  }
  // Documents au-delà du plafond de lecture + copies au-delà du plafond de copie.
  result.skipped = Math.max(0, (count ?? 0) - (data?.length ?? 0)) + Math.max(0, jobs.length - MAX_CARRIED)
  jobs = jobs.slice(0, MAX_CARRIED)

  const stamp = Date.now()
  const copyOne = async (j: CarryJob, i: number): Promise<void> => {
    const d = j.doc
    const baseName = d.file_path.slice(d.file_path.lastIndexOf('/') + 1)
    const target = `missions/${newMissionId}/${stamp}_${i}_${baseName}`
    const { error: cpErr } = await admin.storage.from('documents').copy(d.file_path, target)
    if (cpErr) { console.error('[mission-reprise] copy:', cpErr.message); result.failed += 1; return }
    const { error: insErr } = await admin.from('documents').insert({
      mission_id: newMissionId,
      control_id: j.controlId,
      evidence_item_id: j.evidenceItemId,
      description: j.description,
      uploaded_by: d.uploaded_by,
      file_name: d.file_name,
      file_path: target,
      file_size: d.file_size,
      mime_type: d.mime_type,
      ai_sensitivity: d.ai_sensitivity,
      ai_pii_count: d.ai_pii_count,
      ai_financial_count: d.ai_financial_count,
      ai_secret_count: d.ai_secret_count,
      ai_exposure_at: d.ai_exposure_at,
      ai_detected_categories: d.ai_detected_categories,
      valid_until: d.valid_until,
      carried_from_document_id: d.id,
    })
    if (insErr) {
      console.error('[mission-reprise] insert:', insErr.message)
      await admin.storage.from('documents').remove([target])
      result.failed += 1
      return
    }
    result.copied += 1
  }

  for (let i = 0; i < jobs.length; i += BATCH) {
    if (Date.now() > deadline) { result.skipped += jobs.length - i; break }
    await Promise.all(jobs.slice(i, i + BATCH).map((j, k) => copyOne(j, i + k)))
  }
  return result
}

interface QuestionnairePrefill {
  sourceMissionId: string
  newMissionId: string
  instanceId: string
  templateId: string
  questions: Array<{ code: string; [k: string]: unknown }>
  respondedBy: string
}

/**
 * Questionnaire d'une mission reprise (L4) : les réponses de la mission source au MÊME
 * questionnaire (même modèle, donc mêmes codes de question) sont pré-remplies, marquées
 * is_prefilled pour que l'entité les confirme ou les corrige. Une réponse « fichier »
 * est rattachée à la copie de la preuve reprise (carried_from_document_id), sinon omise ;
 * l'organigramme n'est pas repris. Les questions déjà pré-remplies (contexte client) sont
 * conservées. Non bloquant. Retourne le nombre de réponses pré-remplies.
 */
export async function prefillFromSourceQuestionnaire(admin: SupabaseClient, p: QuestionnairePrefill): Promise<number> {
  const { data: inst, error: iErr } = await admin
    .from('questionnaire_instances').select('id')
    .eq('mission_id', p.sourceMissionId).eq('template_id', p.templateId).maybeSingle()
  if (iErr) { console.error('[mission-reprise] source questionnaire:', iErr.message); return 0 }
  if (!inst) return 0

  const [{ data: prev, error: rErr }, { data: already }] = await Promise.all([
    admin.from('questionnaire_responses').select('question_code, response, skip_reason').eq('instance_id', inst.id),
    admin.from('questionnaire_responses').select('question_code').eq('instance_id', p.instanceId),
  ])
  if (rErr) { console.error('[mission-reprise] source responses:', rErr.message); return 0 }
  const taken = new Set(((already ?? []) as Array<{ question_code: string }>).map((r) => r.question_code))
  const typeOf = new Map(p.questions.map((q) => [q.code, String(q.question_type ?? '')]))

  type Prev = { question_code: string; response: { value?: unknown } | null; skip_reason: string | null }
  const rows = ((prev ?? []) as Prev[]).filter((r) => typeOf.has(r.question_code) && !taken.has(r.question_code)
    && typeOf.get(r.question_code) !== 'organigramme' && (r.response !== null || r.skip_reason !== null))

  // Réponses « fichier » : document d'origine -> copie reprise dans la nouvelle mission.
  const fileDocIds = rows.flatMap((r) => {
    const v = r.response?.value as { document_id?: unknown } | undefined
    return typeOf.get(r.question_code) === 'file' && typeof v?.document_id === 'string' ? [v.document_id] : []
  })
  const copyOf = new Map<string, { id: string; file_name: string; file_path: string }>()
  if (fileDocIds.length > 0) {
    const { data: copies } = await admin.from('documents').select('id, file_name, file_path, carried_from_document_id')
      .eq('mission_id', p.newMissionId).in('carried_from_document_id', fileDocIds)
    for (const c of (copies ?? []) as Array<{ id: string; file_name: string; file_path: string; carried_from_document_id: string }>) {
      copyOf.set(c.carried_from_document_id, c)
    }
  }

  const inserts = rows.flatMap((r) => {
    let response = r.response
    if (typeOf.get(r.question_code) === 'file' && response) {
      const v = response.value as { document_id?: string } | undefined
      const copy = v?.document_id ? copyOf.get(v.document_id) : undefined
      if (!copy) return []
      response = { value: { document_id: copy.id, file_name: copy.file_name, file_path: copy.file_path } }
    }
    return [{
      instance_id: p.instanceId, question_code: r.question_code, response, skip_reason: r.skip_reason,
      responded_by: p.respondedBy, is_prefilled: true,
    }]
  })
  if (inserts.length === 0) return 0
  const { error } = await admin.from('questionnaire_responses').insert(inserts)
  if (error) { console.error('[mission-reprise] prefill insert:', error.message); return 0 }
  return inserts.length
}
