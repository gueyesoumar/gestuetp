import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

/**
 * Reprise d'une mission précédente, même référentiel (L1, migration 00375).
 * Partagé par create-mission (choix à la création) et launch-review (revue périodique).
 */

export type RepriseMode = 'full' | 'evidence'

export function parseRepriseMode(v: unknown): RepriseMode | null {
  return v === 'full' || v === 'evidence' ? v : null
}

interface SourceCheck {
  sourceMissionId: string
  cabinetId: string
  clientOrgId: string
  frameworkId: string
}

/**
 * Revalide côté serveur la mission source choisie par le client : même organisation
 * auditrice et même entité (D2), même référentiel, clôturée, non démo, dans
 * l'ancienneté maximale de l'organisation (D3). Retourne un message d'erreur ou null.
 */
export async function checkRepriseSource(admin: SupabaseClient, c: SourceCheck): Promise<string | null> {
  const { data: src, error } = await admin
    .from('missions')
    .select('id, cabinet_id, client_id, framework_id, status, is_active, is_demo, updated_at')
    .eq('id', c.sourceMissionId)
    .maybeSingle()
  if (error) { console.error('[mission-reprise] source:', error.message); return 'Mission à reprendre introuvable' }
  if (!src) return 'Mission à reprendre introuvable'
  if (src.cabinet_id !== c.cabinetId || src.client_id !== c.clientOrgId || src.framework_id !== c.frameworkId) {
    return 'Mission à reprendre non éligible (organisation, entité ou référentiel différent)'
  }
  if (src.status !== 'closure' || !src.is_active || src.is_demo) return 'Seule une mission clôturée peut être reprise'

  const { data: org } = await admin.from('organizations').select('reprise_max_age_months').eq('id', c.cabinetId).maybeSingle()
  const months = Number((org as { reprise_max_age_months?: number } | null)?.reprise_max_age_months ?? 12)
  const limit = new Date()
  limit.setUTCMonth(limit.getUTCMonth() - months)
  if (new Date(src.updated_at as string) < limit) return `Mission à reprendre trop ancienne (plus de ${months} mois)`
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
  assessment: { control_id: string } | null
}

const MAX_CARRIED = 500
const BATCH = 8

export interface CarryResult { copied: number; failed: number; truncated: boolean }

/**
 * Copie les preuves de la mission source dans la nouvelle mission : fichier copié sous
 * missions/<nouvelle mission>/ (le stockage est cloisonné par mission, cf. 00169), puis
 * ligne documents avec carried_from_document_id. Les preuves de contrôles exclus du
 * nouveau périmètre ne sont pas reprises. Non bloquant : un échec est compté, pas levé.
 */
export async function carryEvidence(admin: SupabaseClient, sourceMissionId: string, newMissionId: string): Promise<CarryResult> {
  const result: CarryResult = { copied: 0, failed: 0, truncated: false }

  const { data: excl } = await admin.from('mission_exclusions').select('control_id').eq('mission_id', newMissionId)
  const excluded = new Set(((excl ?? []) as Array<{ control_id: string }>).map((e) => e.control_id))

  const { data, error } = await admin
    .from('documents')
    .select('id, file_name, file_path, file_size, mime_type, description, control_id, evidence_item_id, uploaded_by, ai_sensitivity, ai_pii_count, ai_financial_count, ai_secret_count, ai_exposure_at, ai_detected_categories, assessment:control_assessments(control_id)')
    .eq('mission_id', sourceMissionId)
    .or('assessment_id.not.is.null,control_id.not.is.null,evidence_item_id.not.is.null,description.like.[CADRAGE:*')
    .order('created_at', { ascending: true })
    .limit(MAX_CARRIED + 1)
  if (error) { console.error('[mission-reprise] documents:', error.message); return result }

  const prefix = `missions/${sourceMissionId}/`
  const all = (data ?? []) as unknown as SourceDoc[]
  result.truncated = all.length > MAX_CARRIED
  const docs = all.slice(0, MAX_CARRIED).filter((d) => {
    const controlId = d.control_id ?? d.assessment?.control_id ?? null
    return d.file_path.startsWith(prefix) && !(controlId && excluded.has(controlId))
  })

  const stamp = Date.now()
  const copyOne = async (d: SourceDoc, i: number): Promise<void> => {
    const baseName = d.file_path.slice(d.file_path.lastIndexOf('/') + 1)
    const target = `missions/${newMissionId}/${stamp}_${i}_${baseName}`
    const { error: cpErr } = await admin.storage.from('documents').copy(d.file_path, target)
    if (cpErr) { console.error('[mission-reprise] copy:', cpErr.message); result.failed += 1; return }
    const { error: insErr } = await admin.from('documents').insert({
      mission_id: newMissionId,
      control_id: d.control_id ?? d.assessment?.control_id ?? null,
      evidence_item_id: d.evidence_item_id,
      description: d.description,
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

  for (let i = 0; i < docs.length; i += BATCH) {
    await Promise.all(docs.slice(i, i + BATCH).map((d, j) => copyOne(d, i + j)))
  }
  return result
}
