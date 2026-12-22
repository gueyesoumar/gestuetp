import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

// Liens entre l'organisation appelante et les organisations tierces.
//
// Un numéro d'immatriculation est public : le connaître ne prouve aucun droit sur
// l'organisation qui le porte. On ne réutilise donc un noeud existant que s'il est déjà
// lié à l'appelant ; sinon l'appelant crée un noeud distinct.
//
// Les fonctions lèvent une erreur si une lecture échoue : l'appelant doit alors refuser
// l'opération, jamais supposer l'absence de lien.

/** Organisation portant ce numéro ET déjà liée à l'appelant (arête active), sinon null. */
export async function findLinkedOrgByRegistration(
  admin: SupabaseClient,
  callerOrgId: string,
  registrationNumber: string,
  requiredType?: string,
): Promise<string | null> {
  if (!registrationNumber) return null

  let query = admin.from('organizations').select('id')
    .eq('registration_number', registrationNumber)
    .neq('id', callerOrgId)
  if (requiredType) query = query.contains('types', [requiredType])
  const { data: orgs, error: orgError } = await query
  if (orgError) throw new Error(`findLinkedOrgByRegistration orgs: ${orgError.message}`)

  const ids = ((orgs ?? []) as Array<{ id: string }>).map((o) => o.id)
  if (ids.length === 0) return null

  const { data: edges, error: edgeError } = await admin.from('organization_relationships')
    .select('target_org_id')
    .eq('actor_org_id', callerOrgId).eq('status', 'active')
    .in('target_org_id', ids)
    .order('created_at').limit(1)
  if (edgeError) throw new Error(`findLinkedOrgByRegistration edges: ${edgeError.message}`)
  return (edges?.[0] as { target_org_id: string } | undefined)?.target_org_id ?? null
}

/**
 * Vrai si l'organisation intéresse quelqu'un d'autre que l'appelant : fiche d'un autre
 * cabinet, lien d'un autre acteur, ou équipe interne (elle utilise la plateforme elle-même).
 */
export async function isOrgShared(
  admin: SupabaseClient,
  orgId: string,
  callerOrgId: string,
): Promise<boolean> {
  const [fiches, edges, staff] = await Promise.all([
    admin.from('cabinet_clients').select('id', { count: 'exact', head: true })
      .eq('client_org_id', orgId).neq('cabinet_id', callerOrgId),
    admin.from('organization_relationships').select('id', { count: 'exact', head: true })
      .eq('target_org_id', orgId).eq('status', 'active').neq('nature', 'self').neq('actor_org_id', callerOrgId),
    admin.from('users').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId).neq('role', 'client'),
  ])
  for (const res of [fiches, edges, staff]) {
    if (res.error || res.count === null) throw new Error(`isOrgShared: ${res.error?.message ?? 'décompte absent'}`)
  }
  return (fiches.count ?? 0) > 0 || (edges.count ?? 0) > 0 || (staff.count ?? 0) > 0
}
