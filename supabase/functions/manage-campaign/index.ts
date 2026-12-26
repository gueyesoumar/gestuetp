import { createClient } from 'npm:@supabase/supabase-js@2'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { mfaRefusal } from '../_shared/mfa.ts'
import { hasCabinetPerm } from '../_shared/cabinet-permissions.ts'
import { logActivity } from '../_shared/audit-log.ts'

/**
 * Edge manage-campaign : création et suppression des campagnes d'audit d'un groupe.
 *
 * Remplace les écritures directes du navigateur (fermées par la migration 00380) : la
 * création de missions exige de vérifier que chaque entité visée appartient bien au
 * périmètre du groupe, ce que les anciennes policies ne faisaient pas.
 */

const MAX_ENTITIES = 500
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GROUP_PERMS = ['can_view_supervision', 'can_create_campaign', 'can_manage_subsidiaries', 'can_view_entity_detail']

interface Caller { id: string; organization_id: string }

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() !== '' && v.trim().length <= max ? v.trim() : null
const uuid = (v: unknown): string | null => (typeof v === 'string' && UUID_RE.test(v) ? v : null)
const date = (v: unknown): string | null =>
  typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(v)) ? v : null

/**
 * can_create_campaign, avec le repli de l'interface (useGroupPermissions) : tant qu'aucune
 * permission de groupe n'est configurée sur les rôles de l'appelant, on se fonde sur
 * can_create_mission. L'interface, elle, ouvre alors le bouton à tous.
 */
async function canManageCampaigns(admin: SupabaseClient, userId: string): Promise<boolean> {
  if (await hasCabinetPerm(admin, userId, 'can_create_campaign')) return true
  const { data, error } = await admin.from('user_platform_roles').select('platform_roles(permissions)').eq('user_id', userId)
  if (error) { console.error('[manage-campaign] roles:', error.message); return false }
  // Client non typé : la relation (clé étrangère simple) est renvoyée comme un objet.
  const rows = (data ?? []) as unknown as Array<{ platform_roles: { permissions: Record<string, unknown> | null } | null }>
  const configured = rows.some((r) => GROUP_PERMS.some((p) => r.platform_roles?.permissions?.[p] !== undefined))
  return !configured && await hasCabinetPerm(admin, userId, 'can_create_mission')
}

async function createCampaign(admin: SupabaseClient, caller: Caller, body: Record<string, unknown>): Promise<Response> {
  const name = text(body.name, 200)
  const periodLabel = text(body.period_label, 50)
  const frameworkId = uuid(body.framework_id)
  const start = date(body.period_start)
  const end = date(body.period_end)
  if (!name || !periodLabel || !frameworkId || !start || !end) return json({ error: 'Informations de campagne incomplètes ou invalides' }, 400)
  if (end < start) return json({ error: 'La date de fin précède la date de début' }, 400)

  const raw = Array.isArray(body.entity_ids) ? body.entity_ids : []
  const entityIds = [...new Set(raw.map(uuid).filter((id): id is string => id !== null))]
  if (entityIds.length === 0 || entityIds.length > MAX_ENTITIES) return json({ error: `Sélectionnez entre 1 et ${MAX_ENTITIES} entités` }, 400)

  const { data: framework, error: fwErr } = await admin.from('frameworks').select('id').eq('id', frameworkId).maybeSingle()
  if (fwErr) { console.error('[manage-campaign] framework:', fwErr.message); return json({ error: 'Vérification du référentiel impossible' }, 500) }
  if (!framework) return json({ error: 'Référentiel introuvable' }, 400)

  // Cloisonnement : uniquement les entités rattachées au groupe de l'appelant.
  const { data: scope, error: scopeErr } = await admin.rpc('get_subsidiary_ids', { parent_id: caller.organization_id })
  if (scopeErr) { console.error('[manage-campaign] scope:', scopeErr.message); return json({ error: 'Vérification des entités impossible' }, 500) }
  const allowed = new Set((scope ?? []) as string[])
  if (entityIds.some((id) => !allowed.has(id))) return json({ error: 'Une entité sélectionnée ne fait pas partie de votre périmètre' }, 403)

  const { data: campaign, error: campErr } = await admin.from('audit_campaigns').insert({
    organization_id: caller.organization_id, framework_id: frameworkId, name, period_label: periodLabel,
    period_start: start, period_end: end, status: 'active',
  }).select('id').single()
  if (campErr || !campaign) { console.error('[manage-campaign] create:', campErr?.message); return json({ error: 'Création de la campagne impossible' }, 500) }

  // Une seule instruction : toutes les missions sont créées, ou aucune.
  const { error: missionsErr } = await admin.from('missions').insert(entityIds.map((clientId) => ({
    cabinet_id: caller.organization_id, client_id: clientId, framework_id: frameworkId, name,
    status: 'initialization', campaign_id: campaign.id, start_date: start, end_date: end,
  })))
  if (missionsErr) {
    console.error('[manage-campaign] missions:', missionsErr.message)
    const { error: undoErr } = await admin.from('audit_campaigns').delete().eq('id', campaign.id)
    if (undoErr) console.error('[manage-campaign] rollback:', undoErr.message)
    // P0001 : quota de missions actives (00125), message rédigé pour l'utilisateur.
    return missionsErr.code === 'P0001' ? json({ error: missionsErr.message }, 409) : json({ error: 'Création des missions impossible' }, 500)
  }

  await logActivity(admin, {
    organizationId: caller.organization_id, actorUserId: caller.id, action: 'campaign.created', targetType: 'campaign',
    targetId: campaign.id, targetLabel: name, summary: `Campagne créée (${entityIds.length} mission(s))`, metadata: { entity_ids: entityIds },
  })
  return json({ success: true, campaign_id: campaign.id }, 201)
}

async function deleteCampaign(admin: SupabaseClient, caller: Caller, body: Record<string, unknown>): Promise<Response> {
  const campaignId = uuid(body.campaign_id)
  if (!campaignId) return json({ error: 'Campagne manquante' }, 400)
  const { data: campaign, error } = await admin.from('audit_campaigns').select('id, name')
    .eq('id', campaignId).eq('organization_id', caller.organization_id).maybeSingle()
  if (error) { console.error('[manage-campaign] load:', error.message); return json({ error: 'Chargement de la campagne impossible' }, 500) }
  if (!campaign) return json({ error: 'Campagne introuvable' }, 404)

  let deleted = 0
  if (body.delete_missions === true) {
    if (!(await hasCabinetPerm(admin, caller.id, 'can_delete_mission'))) return json({ error: 'Vous n\'avez pas le droit de supprimer des missions' }, 403)
    const { data: missions, error: mErr } = await admin.from('missions').select('id, status')
      .eq('campaign_id', campaignId).eq('cabinet_id', caller.organization_id)
    if (mErr) { console.error('[manage-campaign] missions:', mErr.message); return json({ error: 'Chargement des missions impossible' }, 500) }
    // Même règle que delete-mission : un dossier clôturé est conservé.
    const closed = (missions ?? []).filter((m) => m.status === 'closure').length
    if (closed > 0) return json({ error: `${closed} mission(s) clôturée(s) ne peuvent pas être supprimées. Choisissez de conserver les missions.` }, 409)
    const { data: gone, error: delErr } = await admin.from('missions').delete()
      .eq('campaign_id', campaignId).eq('cabinet_id', caller.organization_id).neq('status', 'closure').select('id')
    if (delErr) { console.error('[manage-campaign] delete missions:', delErr.message); return json({ error: 'Suppression des missions impossible' }, 500) }
    deleted = gone?.length ?? 0
  }

  // Missions conservées : détachées par la clé étrangère (ON DELETE SET NULL).
  const { error: campErr } = await admin.from('audit_campaigns').delete().eq('id', campaignId)
  if (campErr) { console.error('[manage-campaign] delete:', campErr.message); return json({ error: 'Suppression de la campagne impossible' }, 500) }

  await logActivity(admin, {
    organizationId: caller.organization_id, actorUserId: caller.id, action: 'campaign.deleted', targetType: 'campaign',
    targetId: campaignId, targetLabel: campaign.name, summary: `Campagne supprimée (${deleted} mission(s) supprimée(s))`,
  })
  return json({ success: true, deleted_missions: deleted })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    if (!token) return json({ error: 'Non autorisé' }, 401)
    const mfaDenied = mfaRefusal(token, corsHeaders)
    if (mfaDenied) return mfaDenied
    const { data: { user }, error: authError } = await admin.auth.getUser(token)
    if (authError || !user) return json({ error: 'Non autorisé' }, 401)

    const { data: profile, error: profileErr } = await admin.from('users')
      .select('id, organization_id, is_active, role').eq('auth_id', user.id).maybeSingle()
    if (profileErr) console.error('[manage-campaign] profile:', profileErr.message)
    if (!profile?.is_active || !profile.organization_id || profile.role === 'client') return json({ error: 'Accès refusé' }, 403)
    const caller: Caller = { id: profile.id, organization_id: profile.organization_id }
    if (!(await canManageCampaigns(admin, caller.id))) return json({ error: 'Vous n\'avez pas le droit de gérer les campagnes' }, 403)

    const body = await req.json().catch(() => null) as Record<string, unknown> | null
    if (body?.action === 'create') return await createCampaign(admin, caller, body)
    if (body?.action === 'delete') return await deleteCampaign(admin, caller, body)
    return json({ error: 'Action inconnue' }, 400)
  } catch (err) {
    console.error('[manage-campaign]', err instanceof Error ? err.message : String(err))
    return json({ error: 'Erreur interne' }, 500)
  }
})
