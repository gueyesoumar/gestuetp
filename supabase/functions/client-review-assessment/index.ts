import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { mfaRefusal } from '../_shared/mfa.ts'
import { notifyMany } from '../_shared/notify.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Non autorisé' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const token = authHeader.replace('Bearer ', '')
    const mfaDenied = mfaRefusal(token, corsHeaders)
    if (mfaDenied) return mfaDenied
    const { data: { user: caller }, error: authError } = await supabaseAdmin.auth.getUser(token)
    if (authError || !caller) {
      return new Response(
        JSON.stringify({ error: 'Non autorisé' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const { data: callerProfile } = await supabaseAdmin
      .from('users')
      .select('id, organization_id, is_active')
      .eq('auth_id', caller.id)
      .single()

    if (!callerProfile) {
      return new Response(
        JSON.stringify({ error: 'Profil introuvable' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Un compte désactivé conserve un JWT valide jusqu'à expiration : on refuse
    // explicitement l'action (cohérent avec close-mission / manage-member).
    if (!callerProfile.is_active) {
      return new Response(
        JSON.stringify({ error: 'Compte désactivé' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Parser le payload
    const { assessment_id, decision, comment } = await req.json() as {
      assessment_id: string
      decision: 'approved' | 'rejected'
      comment: string | null
    }

    if (!assessment_id || !decision) {
      return new Response(
        JSON.stringify({ error: 'assessment_id et decision requis' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (decision === 'rejected' && (!comment || comment.trim().length === 0)) {
      return new Response(
        JSON.stringify({ error: 'Un commentaire est obligatoire pour un rejet' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Charger l'assessment et la mission
    const { data: assessment } = await supabaseAdmin
      .from('control_assessments')
      .select('id, mission_id, status')
      .eq('id', assessment_id)
      .single()

    if (!assessment) {
      return new Response(
        JSON.stringify({ error: 'Assessment introuvable' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verifier que l'appelant est du côté client de la mission
    const { data: mission } = await supabaseAdmin
      .from('missions')
      .select('id, cabinet_id, client_id, status, lead_auditor_id, associate_id')
      .eq('id', assessment.mission_id)
      .single()

    if (!mission || mission.client_id !== callerProfile.organization_id) {
      return new Response(
        JSON.stringify({ error: 'Accès interdit : réservé au client de la mission' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // La mission doit être explicitement en phase de validation client.
    // (Le statut d'évaluation `in_review` est réutilisé pour la revue interne ;
    // sans cette borne, le client agirait sur des évaluations non finalisées.)
    if (mission.status !== 'client_review') {
      return new Response(
        JSON.stringify({ error: 'La mission n’est pas en phase de validation client' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verifier que l'appelant est explicitement Approbateur sur cette mission
    // (cf. migration 00086 - la signature client_review est approver-only)
    // deno-lint-ignore no-explicit-any
    const { data: accessRows } = await (supabaseAdmin
      .from('client_mission_access') as any)
      .select('permission, client_portal_contacts!inner(user_id)')
      .eq('mission_id', assessment.mission_id)
      .eq('client_portal_contacts.user_id', callerProfile.id)
      .eq('permission', 'approver')
      .limit(1)

    if (!accessRows || accessRows.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Permission Approbateur requise pour valider ce contrôle' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verifier que le statut permet la revue client
    if (assessment.status !== 'in_review') {
      return new Response(
        JSON.stringify({ error: 'Ce contrôle n\'est pas en attente de validation client' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Appliquer la decision
    let newStatus: string
    if (decision === 'approved') {
      newStatus = 'approved'
    } else {
      // Rejet client → retour en draft pour l'auditeur (Phase 4)
      newStatus = 'rejected'
    }

    const { error: updateError } = await supabaseAdmin
      .from('control_assessments')
      .update({ status: newStatus })
      .eq('id', assessment_id)

    if (updateError) {
      console.error('client-review update:', updateError.message)
      return new Response(
        JSON.stringify({ error: 'Erreur lors de la validation' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Créer l'entrée de validation
    await supabaseAdmin
      .from('assessment_validations')
      .insert({
        assessment_id,
        stage: 'client_review',
        decision,
        comment: comment || null,
        validated_by: callerProfile.id,
      })

    // Si rejet, repasser le statut en draft pour que l'auditeur puisse corriger
    if (decision === 'rejected') {
      await supabaseAdmin
        .from('control_assessments')
        .update({ status: 'draft' })
        .eq('id', assessment_id)
    }

    // Événement de mission (RFC UX Lot 5) : rejet → toujours ; validation → seulement
    // quand plus aucun contrôle n'est en attente de validation client (mission validée).
    const cabinetId = (mission as { cabinet_id: string }).cabinet_id
    if (decision === 'rejected') {
      await supabaseAdmin.from('mission_status_events').insert({
        mission_id: assessment.mission_id,
        organization_id: cabinetId,
        event_type: 'client_rejected',
        actor_user_id: callerProfile.id,
        reason: comment || null,
        metadata: { assessment_id },
      })
    } else {
      const { data: remaining } = await supabaseAdmin
        .from('control_assessments')
        .select('id')
        .eq('mission_id', assessment.mission_id)
        .eq('status', 'in_review')
      if (!remaining || remaining.length === 0) {
        await supabaseAdmin.from('mission_status_events').insert({
          mission_id: assessment.mission_id,
          organization_id: cabinetId,
          event_type: 'client_validated',
          actor_user_id: callerProfile.id,
        })
      }
    }

    // Notifier l'équipe d'audit de la réponse client (in-app, fail-soft)
    const team = mission as { lead_auditor_id?: string | null; associate_id?: string | null }
    await notifyMany(supabaseAdmin, [team.lead_auditor_id, team.associate_id], {
      type: 'client_response',
      title: decision === 'approved' ? 'Contrôle validé par le client' : 'Contrôle rejeté par le client',
      body: decision === 'approved'
        ? 'Le client a validé un contrôle.'
        : `Le client a rejeté un contrôle${comment ? ` : ${comment}` : '.'}`,
      link: `/missions/${assessment.mission_id}`,
      metadata: { mission_id: assessment.mission_id, assessment_id },
    })

    return new Response(
      JSON.stringify({ success: true, new_status: decision === 'approved' ? 'approved' : 'draft' }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    console.error('client-review unexpected:', err)
    return new Response(
      JSON.stringify({ error: 'Erreur interne' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
