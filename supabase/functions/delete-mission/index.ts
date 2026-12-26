import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { mfaRefusal } from '../_shared/mfa.ts'
import { logActivity } from '../_shared/audit-log.ts'
import { hasCabinetPerm } from '../_shared/cabinet-permissions.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)

    // 1. Identifier l'appelant
    const authHeader = req.headers.get('Authorization') ?? req.headers.get('x-auth-token')
    let callerId: string | null = null

    if (authHeader) {
      const token = authHeader.replace('Bearer ', '')
      const mfaDenied = mfaRefusal(token, corsHeaders)
      if (mfaDenied) return mfaDenied
      const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
      if (!authError && user) callerId = user.id
    }

    if (!callerId) {
      return new Response(
        JSON.stringify({ error: 'Non autorisé' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 2. Profil de l'appelant
    const { data: callerProfile } = await supabaseAdmin
      .from('users')
      .select('id, organization_id')
      .eq('auth_id', callerId)
      .single()

    if (!callerProfile) {
      return new Response(
        JSON.stringify({ error: 'Profil introuvable' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 3. Parser le payload
    const { mission_id } = await req.json()
    if (!mission_id) {
      return new Response(
        JSON.stringify({ error: 'mission_id requis' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 4. Verifier que la mission existe et appartient au cabinet de l'appelant
    const { data: mission, error: missionError } = await supabaseAdmin
      .from('missions')
      .select('id, name, cabinet_id, client_id, framework_id, associate_id, status, is_demo, created_at')
      .eq('id', mission_id)
      .single()

    if (missionError || !mission) {
      return new Response(
        JSON.stringify({ error: 'Mission introuvable' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Seuls les membres du cabinet peuvent supprimer
    if (mission.cabinet_id !== callerProfile.organization_id) {
      return new Response(
        JSON.stringify({ error: 'Accès interdit' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Permission cabinet - can_delete_mission obligatoire
    if (!(await hasCabinetPerm(supabaseAdmin, callerProfile.id, 'can_delete_mission'))) {
      return new Response(
        JSON.stringify({ error: 'Permission can_delete_mission requise' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Intégrité de la piste probante (constat M5) : une mission CLÔTURÉE ne peut
    // pas être supprimée en dur (le CASCADE effacerait évaluations, validations,
    // preuves et rapport d'un dossier finalisé). Elle doit rester archivée.
    if (mission.status === 'closure') {
      return new Response(
        JSON.stringify({ error: 'Une mission clôturée ne peut pas être supprimée (préservation de la piste d\'audit).' }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // 5. Supprimer la mission (CASCADE supprime tout : membres, assessments, validations, docs, etc.)
    const { data: deleted, error: deleteError } = await supabaseAdmin
      .from('missions')
      .delete()
      .eq('id', mission_id)
      .select('id')

    if (deleteError) {
      console.error('delete-mission:', deleteError.message)
      return new Response(
        JSON.stringify({ error: 'Erreur lors de la suppression' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Piste d'audit (fail-open). Le trigger de missions ne voit pas l'auteur en
    // service_role : sans cette entrée, la suppression ne laisserait aucune trace.
    // Rien à journaliser si une requête simultanée a déjà supprimé la mission.
    if ((deleted ?? []).length > 0) {
      await logActivity(supabaseAdmin, {
        organizationId: mission.cabinet_id,
        actorUserId: callerProfile.id,
        action: 'mission.deleted',
        targetType: 'mission',
        targetId: mission.id,
        targetLabel: mission.name,
        summary: `Mission supprimée : ${mission.name}`,
        metadata: {
          status: mission.status, client_id: mission.client_id, framework_id: mission.framework_id,
          is_demo: mission.is_demo, created_at: mission.created_at,
        },
      })
    }

    return new Response(
      JSON.stringify({ success: true }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    console.error('delete-mission unexpected:', err)
    return new Response(
      JSON.stringify({ error: 'Erreur interne' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
