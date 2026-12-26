// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { authenticateCaller } from '../_shared/auth.ts'
import { hasCabinetPerm } from '../_shared/cabinet-permissions.ts'

/**
 * probative-log : contrôle d'intégrité du journal à valeur probante (Gëstu Regul / S1).
 *
 * Action : verify, qui rejoue la chaîne (verify_probative_chain) et renvoie l'intégrité.
 * L'ajout libre n'existe pas : seules les fonctions métier (mesures, incidents) y écrivent.
 *
 * Gardes : staff régulateur (org de type group) ayant can_view_audit_trail.
 */

interface Payload { action?: string }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const auth = await authenticateCaller(admin, req)
    if (!auth.ok) return json({ error: auth.message }, auth.status)
    const caller = auth.profile
    if (caller.role === 'client') return json({ error: 'Accès refusé' }, 403)
    if (!(await hasCabinetPerm(admin, caller.id, 'can_view_audit_trail'))) {
      return json({ error: 'Vous n\'avez pas la permission de consulter la piste d\'audit.' }, 403)
    }

    const { data: callerOrg } = await admin
      .from('organizations').select('types').eq('id', caller.organization_id).single()
    if (!(Array.isArray(callerOrg?.types) && callerOrg!.types.includes('group'))) {
      return json({ error: "Votre organisation n'est pas un régulateur" }, 403)
    }

    const body = (await req.json()) as Payload

    if (body.action === 'verify') {
      const { data, error } = await admin.rpc('verify_probative_chain')
      if (error) {
        console.error('[probative-log] verify:', error.message)
        return json({ error: 'Vérification impossible' }, 500)
      }
      const row = Array.isArray(data) ? data[0] : data
      return json({ integrity: row ?? { ok: true, checked: 0, broken_seq: null } })
    }

    return json({ error: 'Action inconnue' }, 400)
  } catch (e) {
    console.error('[probative-log] unexpected:', e instanceof Error ? e.message : String(e))
    return json({ error: 'Erreur interne' }, 500)
  }
})
