import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { mfaRefusal } from '../_shared/mfa.ts'
import { logActivity } from '../_shared/audit-log.ts'

/**
 * Edge Function : delete-demo-data (E4 — bac à sable)
 *
 * Supprime le bac à sable de l'APPELANT en un clic. Strictement borné aux lignes
 * is_demo=true ET demo_owner_id=appelant → ne touche JAMAIS une vraie donnée,
 * même une mission « clôturée » (le garde-fou de clôture de delete-mission ne
 * s'applique pas : on supprime directement en table, ce qui déclenche les
 * ON DELETE CASCADE des ~24 tables enfants d'une mission).
 *
 * Ordre imposé par les FK : missions (RESTRICT sur le nœud client) → fiche →
 * nœud organisation (best-effort, ignoré s'il reste référencé).
 */

function json(data: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

// Format posé par seed-demo-data (demoSlug). create-client ne peut pas le produire : son
// suffixe horodaté est plus long.
const DEMO_SLUG = /^client-demo-[0-9a-z]+-[0-9a-z]{1,4}$/

/**
 * Ne garde que les organisations réellement créées pour la démo. Le drapeau is_demo de la
 * fiche ne suffit pas : il a pu être posé sur une organisation réelle avant 00381.
 */
async function keepDemoOrgs(admin: SupabaseClient, orgIds: string[], cabinetId: string): Promise<string[]> {
  if (orgIds.length === 0) return []
  const { data: orgs, error: orgError } = await admin
    .from('organizations').select('id, slug').in('id', orgIds).contains('types', ['client'])
  const { data: others, error: otherError } = await admin
    .from('cabinet_clients').select('client_org_id').in('client_org_id', orgIds).neq('cabinet_id', cabinetId)
  if (orgError || otherError) {
    throw new Error(`keepDemoOrgs: ${orgError?.message ?? otherError?.message}`)
  }
  const shared = new Set(((others ?? []) as Array<{ client_org_id: string }>).map((o) => o.client_org_id))
  return ((orgs ?? []) as Array<{ id: string; slug: string }>)
    .filter((o) => DEMO_SLUG.test(o.slug) && !shared.has(o.id))
    .map((o) => o.id)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Non autorisé' }, 401)
    const mfaDenied = mfaRefusal(authHeader.replace('Bearer ', ''), corsHeaders)
    if (mfaDenied) return mfaDenied
    const { data: { user: caller }, error: authError } = await admin.auth.getUser(authHeader.replace('Bearer ', ''))
    if (authError || !caller) return json({ error: 'Non autorisé' }, 401)

    const { data: profile, error: profileError } = await admin
      .from('users')
      .select('id, organization_id, is_active, role')
      .eq('auth_id', caller.id)
      .single()
    if (profileError || !profile?.organization_id) return json({ error: 'Profil introuvable' }, 403)
    // La démo est réservée au personnel actif : ni contact client, ni compte désactivé.
    if (!profile.is_active || profile.role === 'client') return json({ error: 'Accès refusé' }, 403)
    const cabinetId = (profile as { id: string; organization_id: string }).organization_id
    const ownerId = (profile as { id: string }).id

    // 1. Missions de démo de l'appelant → suppression directe (cascade enfants).
    const { data: missions } = await admin
      .from('missions')
      .select('id')
      .eq('cabinet_id', cabinetId)
      .eq('is_demo', true)
      .eq('demo_owner_id', ownerId)
    const missionIds = (missions ?? []).map((m) => (m as { id: string }).id)
    for (const mid of missionIds) {
      const { error } = await admin.from('missions').delete().eq('id', mid).eq('is_demo', true).eq('demo_owner_id', ownerId)
      if (error) console.warn('[delete-demo-data] mission', mid, error.message)
    }

    // 1b. Registre de risques de démo (migration 00239). Les barrières
    //     (risk_control_links) cascadent avec le scénario. Org-scoped → non couvert
    //     par la cascade des missions (source_mission_id est SET NULL).
    const { error: riskErr } = await admin
      .from('risk_scenarios')
      .delete()
      .eq('organization_id', cabinetId)
      .eq('is_demo', true)
      .eq('demo_owner_id', ownerId)
    if (riskErr) console.warn('[delete-demo-data] risk_scenarios:', riskErr.message)

    // 2. Fiches de démo de l'appelant.
    const { data: fiches } = await admin
      .from('cabinet_clients')
      .select('id, client_org_id')
      .eq('cabinet_id', cabinetId)
      .eq('is_demo', true)
      .eq('demo_owner_id', ownerId)
    const ficheOrgIds = (fiches ?? []).map((f) => (f as { client_org_id: string | null }).client_org_id).filter((v): v is string => !!v)
    const orgIds = await keepDemoOrgs(admin, ficheOrgIds, cabinetId)
    if (orgIds.length < ficheOrgIds.length) {
      console.warn('[delete-demo-data] organisations conservées (non créées pour la démo):', ficheOrgIds.length - orgIds.length)
    }

    const { error: ficheErr } = await admin
      .from('cabinet_clients')
      .delete()
      .eq('cabinet_id', cabinetId)
      .eq('is_demo', true)
      .eq('demo_owner_id', ownerId)
    if (ficheErr) console.warn('[delete-demo-data] fiches:', ficheErr.message)

    // 2b. Utilisateurs client de démo (auteurs des observations). Rattachés à l'org
    //     de démo → supprimés AVANT l'org (users.organization_id la référence). La
    //     suppression du compte Auth cascade le profil public.users. Les observations
    //     (observation_by RESTRICT) ont déjà disparu avec les missions (étape 1).
    for (const orgId of orgIds) {
      const { data: clientUsers } = await admin
        .from('users').select('auth_id').eq('organization_id', orgId).eq('role', 'client')
      for (const u of ((clientUsers ?? []) as Array<{ auth_id: string | null }>)) {
        if (u.auth_id) {
          const { error } = await admin.auth.admin.deleteUser(u.auth_id)
          if (error) console.warn('[delete-demo-data] client user', u.auth_id, error.message)
        }
      }
    }

    // 3. Nœuds organisation de démo (best-effort) : arête d'engagement puis nœud.
    //    Si un nœud reste référencé (ne devrait pas hors démo), on ignore l'échec.
    for (const orgId of orgIds) {
      await admin.from('organization_relationships').delete().eq('target_org_id', orgId)
      const { error } = await admin.from('organizations').delete().eq('id', orgId).contains('types', ['client'])
      if (error) console.warn('[delete-demo-data] org node', orgId, error.message)
    }

    await logActivity(admin, {
      organizationId: cabinetId,
      actorUserId: ownerId,
      action: 'demo.deleted',
      targetType: 'client',
      targetLabel: 'Client Démo',
      summary: `Bac à sable supprimé (${missionIds.length} mission(s))`,
    })

    return json({ ok: true, deleted_missions: missionIds.length, deleted_clients: (fiches ?? []).length })
  } catch (err) {
    console.error('[delete-demo-data]', err instanceof Error ? err.message : err)
    return json({ error: 'Erreur interne' }, 500)
  }
})
