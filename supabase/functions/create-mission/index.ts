import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { logActivity } from '../_shared/audit-log.ts'
import { hasCabinetPerm } from '../_shared/cabinet-permissions.ts'
import { notifyMany } from '../_shared/notify.ts'
import { carryEvidence, checkRepriseSource, parseRepriseMode, type CarryResult } from '../_shared/mission-reprise.ts'

type MissionKind = 'audit' | 'continuous_supervision'

interface CreateMissionPayload {
  name: string
  description: string
  /** Chemin Comply : fiche client du cabinet. */
  cabinet_client_id?: string
  /** Chemin Regul : organisation assujettie (entité du sous-arbre régulateur). */
  assujetti_org_id?: string
  /** Chemin Entreprise / auto-évaluation : l'org s'audite elle-même (client = cabinet). */
  reflexive?: boolean
  framework_id: string
  lead_auditor_id: string
  associate_id: string
  start_date: string
  end_date: string
  member_ids: string[]
  kind?: MissionKind
  /** Périmètre optionnel : CONTRÔLES retenus. Le complément est persisté en
   *  exclusions (mission_exclusions). Absent -> aucune exclusion (rétro-compatible). */
  scope_control_ids?: string[]
  /** Template de parcours choisi (RFC 0009). Absent -> template is_default de l'org. */
  workflow_template_id?: string
  /** Surcharge du consentement IA (RFC 0012). null = hérite de la fiche client. */
  ai_consent_override?: boolean | null
  /** Surcharge de l'anonymisation IA (RFC 0012 P4). null = hérite de la fiche client. */
  ai_anonymize_override?: boolean | null
  /** Reprise d'une mission clôturée (L1/L2) : même org et entité ; autre référentiel via correspondances. */
  reprise_source_mission_id?: string | null
  /** full = cotations à confirmer + preuves ; evidence = preuves seules. Absent = aucune reprise. */
  reprise_mode?: 'full' | 'evidence' | null
}

function quarterLabel(dateIso: string): string {
  const d = new Date(dateIso)
  const q = Math.floor(d.getUTCMonth() / 3) + 1
  return `Q${q} ${d.getUTCFullYear()}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)

    // 1. Identifier l'appelant via le JWT (Authorization OU x-auth-token).
    //    L'identite provient EXCLUSIVEMENT du token verifie cryptographiquement
    //    par auth.getUser. Aucun fallback sur un header fourni par le client :
    //    ce serait une usurpation d'identite (le client tourne en service_role,
    //    donc plus aucune barriere RLS ne rattraperait la fuite).
    const authHeader = req.headers.get('Authorization') ?? req.headers.get('x-auth-token')

    let callerId: string | null = null

    if (authHeader) {
      const token = authHeader.replace('Bearer ', '')
      const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
      if (!authError && user) {
        callerId = user.id
      }
    }

    if (!callerId) {
      return new Response(
        JSON.stringify({ error: 'Non autorisé' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 2. Profil de l'appelant
    const { data: callerProfile, error: profileError } = await supabaseAdmin
      .from('users')
      .select('id, organization_id')
      .eq('auth_id', callerId)
      .single()

    if (profileError || !callerProfile) {
      return new Response(
        JSON.stringify({ error: 'Profil introuvable' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 2.bis Permissions cabinet - can_create_mission obligatoire
    if (!(await hasCabinetPerm(supabaseAdmin, callerProfile.id, 'can_create_mission'))) {
      return new Response(
        JSON.stringify({ error: 'Permission can_create_mission requise' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 3. Parser le payload
    const body: CreateMissionPayload = await req.json()
    const {
      name, description, cabinet_client_id, framework_id,
      lead_auditor_id, associate_id, start_date, end_date, member_ids,
    } = body
    const kind: MissionKind = body.kind === 'continuous_supervision' ? 'continuous_supervision' : 'audit'

    if (!name || !framework_id || !lead_auditor_id || !associate_id || !start_date || !end_date || (!cabinet_client_id && !body.assujetti_org_id && !body.reflexive)) {
      return new Response(
        JSON.stringify({ error: 'Champs requis manquants' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 3.bis Permissions sur la désignation du chef de mission
    // - Si on désigne quelqu'un d'autre que soi-même → can_designate_lead requis
    // - Le désigné doit avoir can_be_lead
    if (lead_auditor_id !== callerProfile.id) {
      if (!(await hasCabinetPerm(supabaseAdmin, callerProfile.id, 'can_designate_lead'))) {
        return new Response(
          JSON.stringify({ error: 'Permission can_designate_lead requise pour désigner un autre chef de mission' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }
    if (!(await hasCabinetPerm(supabaseAdmin, lead_auditor_id, 'can_be_lead'))) {
      return new Response(
        JSON.stringify({ error: 'Le chef de mission désigné n\'a pas la permission can_be_lead' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 3.ter Séparation des devoirs + cloisonnement de l'équipe (constats E3/M1).
    // - L'associé (validateur ultime) et le chef doivent être DEUX personnes
    //   distinctes, sinon une seule personne peut produire ET valider un audit.
    // - Chef, associé et membres doivent appartenir à l'organisation de l'appelant
    //   (create_mission_tx tourne en service_role et ne le vérifie pas).
    if (associate_id === lead_auditor_id) {
      return new Response(
        JSON.stringify({ error: 'L\'associé et le chef de mission doivent être deux personnes différentes' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    const teamIds = [...new Set([lead_auditor_id, associate_id, ...(member_ids ?? [])].filter(Boolean))]
    const { data: teamRows, error: teamErr } = await supabaseAdmin
      .from('users')
      .select('id, organization_id')
      .in('id', teamIds)
    if (teamErr) {
      console.error('create-mission team check:', teamErr.message)
      return new Response(
        JSON.stringify({ error: 'Erreur lors de la vérification de l\'équipe' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    if ((teamRows?.length ?? 0) !== teamIds.length ||
        (teamRows ?? []).some((u: { organization_id: string }) => u.organization_id !== callerProfile.organization_id)) {
      return new Response(
        JSON.stringify({ error: 'Un membre de l\'équipe n\'appartient pas à votre organisation' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 4-5. Résoudre l'organisation cible (client audité).
    let clientOrgId: string | null = null

    if (body.reflexive) {
      // Chemin Entreprise / auto-évaluation (RFC 0013 B5) : l'org s'audite elle-même.
      // client_id = cabinet_id = org de l'appelant → mission réflexive (pas de portail,
      // pas de validation client). Aucun risque cross-tenant : la cible EST l'org de
      // l'appelant, déjà porteuse de can_create_mission. Le trigger de graphe (00213)
      // saute l'arête cabinet↔client quand les deux sont égaux.
      clientOrgId = callerProfile.organization_id
    } else if (body.assujetti_org_id) {
      // Chemin Regul : l'assujetti est une organisation entité. Cloisonnement -
      // il doit appartenir au sous-arbre du régulateur appelant (get_subsidiary_ids
      // récursif, SECURITY DEFINER). Pas de fiche cabinet_clients requise.
      const { data: descRows } = await supabaseAdmin.rpc('get_subsidiary_ids', { parent_id: callerProfile.organization_id })
      const descendants = new Set<string>(
        ((descRows ?? []) as Array<string | { get_subsidiary_ids?: string; id?: string }>)
          .map((r) => (typeof r === 'string' ? r : (r.get_subsidiary_ids ?? r.id ?? '')))
      )
      if (!descendants.has(body.assujetti_org_id)) {
        return new Response(
          JSON.stringify({ error: "Cet assujetti n'appartient pas à votre périmètre" }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      clientOrgId = body.assujetti_org_id
    } else {
      // Chemin Comply : via la fiche client du cabinet. Depuis P1a (RFC 0007),
      // l'organisation cliente est créée DÈS la création du client (create-client) ;
      // create-mission ne matérialise plus paresseusement. Garde-fou : une fiche
      // sans client_org_id ne devrait plus exister.
      const { data: cabinetClient, error: ccError } = await supabaseAdmin
        .from('cabinet_clients')
        .select('id, cabinet_id, client_org_id')
        .eq('id', cabinet_client_id)
        .single()

      if (ccError || !cabinetClient) {
        return new Response(
          JSON.stringify({ error: 'Client introuvable' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (cabinetClient.cabinet_id !== callerProfile.organization_id) {
        return new Response(
          JSON.stringify({ error: 'Accès interdit à ce client' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (!cabinetClient.client_org_id) {
        return new Response(
          JSON.stringify({ error: 'Client non initialisé (organisation manquante). Recréez le client.' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      clientOrgId = cabinetClient.client_org_id
    }

    // 6. Verifier que le referentiel existe
    const { data: framework, error: fwError } = await supabaseAdmin
      .from('frameworks')
      .select('id')
      .eq('id', framework_id)
      .single()

    if (fwError || !framework) {
      return new Response(
        JSON.stringify({ error: 'Référentiel introuvable' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 6.ter Reprise d'une mission précédente (L1) : revalidation serveur du choix client.
    const repriseMode = parseRepriseMode(body.reprise_mode)
    const repriseSourceId = repriseMode && typeof body.reprise_source_mission_id === 'string' ? body.reprise_source_mission_id : null
    if (repriseSourceId && clientOrgId) {
      const repriseErr = await checkRepriseSource(supabaseAdmin, {
        sourceMissionId: repriseSourceId, cabinetId: callerProfile.organization_id,
        clientOrgId,
      })
      if (repriseErr) {
        return new Response(
          JSON.stringify({ error: repriseErr }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // 6.bis Périmètre optionnel (refonte création) : le front fournit les CONTRÔLES
    //       retenus (granularité la plus fine). On persiste le complément en
    //       exclusions (modèle cohérent avec le cadrage). Absent -> aucune exclusion
    //       (rétro-compatible avec l'écran Regul et l'ancien front Comply).
    let excludedControlIds: string[] = []
    const scopeControlIds = Array.isArray(body.scope_control_ids) ? body.scope_control_ids.filter(Boolean) : []
    if (scopeControlIds.length > 0) {
      // Ensemble complet des contrôles du référentiel (via ses domaines).
      const { data: fwDomains, error: domErr } = await supabaseAdmin
        .from('domains')
        .select('id')
        .eq('framework_id', framework_id)
      if (domErr) {
        console.error('create-mission domains:', domErr.message)
        return new Response(
          JSON.stringify({ error: 'Erreur lors de la résolution du périmètre' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      const domainIds = (fwDomains ?? []).map((d: { id: string }) => d.id)
      const { data: fwControls, error: ctrlErr } = await supabaseAdmin
        .from('controls')
        .select('id')
        .in('domain_id', domainIds)
      if (ctrlErr) {
        console.error('create-mission controls:', ctrlErr.message)
        return new Response(
          JSON.stringify({ error: 'Erreur lors de la résolution du périmètre' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      const allControlIds = new Set((fwControls ?? []).map((c: { id: string }) => c.id))
      // IDOR : refuser tout contrôle retenu hors du référentiel de la mission.
      if (scopeControlIds.some((id) => !allControlIds.has(id))) {
        return new Response(
          JSON.stringify({ error: 'Périmètre invalide : un contrôle n\'appartient pas au référentiel' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      const retained = new Set(scopeControlIds)
      excludedControlIds = [...allControlIds].filter((id) => !retained.has(id))
    }

    // 6.ter En supervision continue, bornes du 1er cycle (trimestre courant / start_date).
    let cycleLabel: string | null = null
    let cycleStart: string | null = null
    let cycleEnd: string | null = null
    if (kind === 'continuous_supervision') {
      const startD = new Date(start_date)
      const quarterStartMonth = startD.getUTCMonth() - (startD.getUTCMonth() % 3)
      cycleLabel = quarterLabel(start_date)
      cycleStart = new Date(Date.UTC(startD.getUTCFullYear(), quarterStartMonth, 1)).toISOString().slice(0, 10)
      cycleEnd = new Date(Date.UTC(startD.getUTCFullYear(), quarterStartMonth + 3, 0)).toISOString().slice(0, 10)
    }

    // 7. Créer la mission + cycle + membres + exclusions EN UNE TRANSACTION
    //    (create_mission_tx, SECURITY DEFINER). Atomicité : plus d'état partiel
    //    (mission sans équipe) comme avec les inserts séparés d'avant.
    // Template de parcours (RFC 0009) : valider qu'il appartient à l'org appelante.
    let workflowTemplateId: string | null = null
    if (body.workflow_template_id) {
      const { data: tpl } = await supabaseAdmin
        .from('organization_workflow_templates')
        .select('id')
        .eq('id', body.workflow_template_id)
        .eq('organization_id', callerProfile.organization_id)
        .maybeSingle()
      if (!tpl) {
        return new Response(
          JSON.stringify({ error: 'Template de parcours invalide' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      workflowTemplateId = body.workflow_template_id
    }

    const { data: newMissionId, error: txError } = await supabaseAdmin.rpc('create_mission_tx', {
      p_cabinet_id: callerProfile.organization_id,
      p_client_id: clientOrgId,
      p_framework_id: framework_id,
      p_name: name,
      p_description: description ?? '',
      p_kind: kind,
      p_lead_auditor_id: lead_auditor_id,
      p_associate_id: associate_id,
      p_start_date: start_date,
      p_end_date: end_date,
      p_member_ids: member_ids ?? [],
      p_excluded_control_ids: excludedControlIds,
      p_created_by: callerProfile.id,
      p_cycle_label: cycleLabel,
      p_cycle_start: cycleStart,
      p_cycle_end: cycleEnd,
      p_template_id: workflowTemplateId,
    })

    if (txError || !newMissionId) {
      console.error('create-mission tx:', txError?.message)
      return new Response(
        JSON.stringify({ error: 'Erreur lors de la création de la mission' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Reprise (L1) : lien vers la mission source. Les preuves sont copiées tout à la fin.
    let repriseLinked = false
    if (repriseSourceId && repriseMode) {
      const { error: linkErr } = await supabaseAdmin
        .from('missions')
        .update({ review_of_mission_id: repriseSourceId, reprise_mode: repriseMode })
        .eq('id', newMissionId)
      if (linkErr) console.error('create-mission reprise link:', linkErr.message)
      repriseLinked = !linkErr
    }

    // Surcharge du consentement IA (RFC 0012, P2) : NULL = hérite de la fiche client ;
    // true/false = force pour cette mission. Non bloquant.
    if (body.ai_consent_override === true || body.ai_consent_override === false) {
      const { error: consentErr } = await supabaseAdmin
        .from('missions')
        .update({ ai_consent_override: body.ai_consent_override })
        .eq('id', newMissionId)
      if (consentErr) console.error('create-mission ai_consent_override:', consentErr.message)
    }

    // Surcharge de l'anonymisation IA (RFC 0012 P4) : même logique. Non bloquant.
    if (body.ai_anonymize_override === true || body.ai_anonymize_override === false) {
      const { error: anonErr } = await supabaseAdmin
        .from('missions')
        .update({ ai_anonymize_override: body.ai_anonymize_override })
        .eq('id', newMissionId)
      if (anonErr) console.error('create-mission ai_anonymize_override:', anonErr.message)
    }

    // 7.bis Snapshot probant (P1b, RFC 0007 §8.1) - fige le contexte d'engagement
    //       à l'ouverture de la mission, pour que le rapport reflète l'état au
    //       moment de l'audit (le profil vivant, lui, peut évoluer ensuite).
    //       Non bloquant : le trigger 00213 a posé engagement_id AVANT insert.
    try {
      const { data: mrow } = await supabaseAdmin
        .from('missions').select('engagement_id').eq('id', newMissionId).maybeSingle()
      if (mrow?.engagement_id) {
        const { data: prof } = await supabaseAdmin
          .from('engagement_profiles')
          .select('effectifs, chiffre_affaires, nombre_sites, activites_principales, structure_hierarchique, parties_interessees, exigences_reglementaires, it_environment, it_systems, notes')
          .eq('engagement_id', mrow.engagement_id)
          .maybeSingle()
        if (prof) {
          await supabaseAdmin
            .from('missions')
            .update({ engagement_snapshot: { ...prof, captured_at: new Date().toISOString() } })
            .eq('id', newMissionId)
        }
      }
    } catch (snapErr) {
      console.error('create-mission snapshot:', snapErr instanceof Error ? snapErr.message : snapErr)
    }

    await logActivity(supabaseAdmin, {
      organizationId: callerProfile.organization_id, actorUserId: callerProfile.id,
      action: 'mission.created', targetType: 'mission', targetId: newMissionId, targetLabel: name,
      summary: `Mission créée : ${name}`,
    })

    // Notifier l'équipe affectée (hors créateur/chef de mission) (in-app, fail-soft)
    await notifyMany(supabaseAdmin, [associate_id, ...(member_ids ?? [])].filter((id) => id !== callerProfile.id), {
      type: 'mission_assigned',
      title: 'Nouvelle affectation',
      body: `Vous avez été affecté(e) à la mission « ${name} ».`,
      link: `/missions/${newMissionId}`,
      metadata: { mission_id: newMissionId },
    })

    // Reprise (L1) : copie des preuves EN DERNIER (étape longue). Non bloquant : le résultat
    // est renvoyé pour que l'écran signale les preuves manquantes.
    let carried: CarryResult | null = null
    if (repriseLinked && repriseSourceId) {
      carried = await carryEvidence(supabaseAdmin, repriseSourceId, newMissionId as string)
      await logActivity(supabaseAdmin, {
        organizationId: callerProfile.organization_id, actorUserId: callerProfile.id,
        action: 'mission.reprise', targetType: 'mission', targetId: newMissionId, targetLabel: name,
        summary: `Reprise de la mission ${repriseSourceId} (${repriseMode === 'full' ? 'cotations et preuves' : 'preuves'}) : ${carried.copied} preuve(s) reprise(s), ${carried.failed + carried.skipped} non copiée(s), ${carried.expired} expirée(s)`,
        metadata: { source_mission_id: repriseSourceId, mode: repriseMode, ...carried },
      })
    }

    return new Response(
      JSON.stringify({ success: true, mission_id: newMissionId, carried, reprise_failed: !!repriseSourceId && !repriseLinked }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    console.error('create-mission unexpected:', err)
    return new Response(
      JSON.stringify({ error: 'Erreur interne' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
