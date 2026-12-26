import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

/**
 * Crée les demandes de preuves d'une mission à partir de lignes du catalogue
 * (evidence_catalog). Une seule demande par preuve mutualisée (evidence_item_id), en
 * conservant une ligne catalogue représentative pour decline/escalate ; une demande par
 * ligne pour les preuves non mutualisées. Idempotent (upsert).
 * Partagé par request-evidence et la reprise de mission (L3, preuves expirées).
 * Retourne le nombre de demandes, ou null en cas d'erreur (déjà journalisée).
 */
export async function createEvidenceRequests(
  admin: SupabaseClient,
  missionId: string,
  catalogIds: string[],
  requestedBy: string,
): Promise<number | null> {
  if (catalogIds.length === 0) return 0
  const { data: catRows, error: catErr } = await admin
    .from('evidence_catalog')
    .select('id, evidence_item_id')
    .in('id', catalogIds)
  if (catErr) { console.error('[evidence-requests] catalog:', catErr.message); return null }

  const canonicalByItem = new Map<string, string>()
  const legacyCatalogIds: string[] = []
  for (const row of (catRows ?? []) as { id: string; evidence_item_id: string | null }[]) {
    if (row.evidence_item_id) {
      if (!canonicalByItem.has(row.evidence_item_id)) canonicalByItem.set(row.evidence_item_id, row.id)
    } else {
      legacyCatalogIds.push(row.id)
    }
  }

  let count = 0
  if (canonicalByItem.size > 0) {
    const entries = [...canonicalByItem.entries()].map(([itemId, repCatalogId]) => ({
      mission_id: missionId, evidence_catalog_id: repCatalogId, evidence_item_id: itemId,
      requested_by: requestedBy, status: 'pending',
    }))
    const { data, error } = await admin
      .from('mission_evidence_requests')
      .upsert(entries, { onConflict: 'mission_id,evidence_item_id' })
      .select('id')
    if (error) { console.error('[evidence-requests] canonical insert:', error.message); return null }
    count += data?.length ?? 0
  }
  if (legacyCatalogIds.length > 0) {
    const entries = legacyCatalogIds.map((ecId) => ({
      mission_id: missionId, evidence_catalog_id: ecId, requested_by: requestedBy, status: 'pending',
    }))
    const { data, error } = await admin
      .from('mission_evidence_requests')
      .upsert(entries, { onConflict: 'mission_id,evidence_catalog_id' })
      .select('id')
    if (error) { console.error('[evidence-requests] legacy insert:', error.message); return null }
    count += data?.length ?? 0
  }
  return count
}
