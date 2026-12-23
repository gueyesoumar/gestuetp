import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'
import { logActivity } from '../_shared/audit-log.ts'
import { sendEmail } from '../_shared/resend.ts'
import { clientInviteTemplate } from '../_shared/email-templates.ts'
import { buildEmailFrom, loadCabinetEmailBranding } from '../_shared/email-branding.ts'
import { resolveCabinetSiteUrl } from '../_shared/cabinet-site-url.ts'
import { createSetupToken, buildSetupLink } from '../_shared/setup-token.ts'
import { authenticateCaller } from '../_shared/auth.ts'
import { hasCabinetPerm } from '../_shared/cabinet-permissions.ts'

interface InvitePayload {
  cabinet_client_id: string
  contact_name: string
  email: string
  phone?: string
  job_title?: string
  mission_id: string
  permission: 'contributor' | 'viewer'
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    // Authentifier l'appelant (+ is_active) puis exiger la permission de gestion des membres
    const auth = await authenticateCaller(admin, req)
    if (!auth.ok) {
      return new Response(
        JSON.stringify({ error: auth.message }),
        { status: auth.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    const callerProfile = auth.profile

    if (!(await hasCabinetPerm(admin, callerProfile.id, 'can_manage_members'))) {
      return new Response(
        JSON.stringify({ error: 'Permission can_manage_members requise' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const body: InvitePayload = await req.json()
    const { cabinet_client_id, contact_name, email, phone, job_title, mission_id, permission } = body

    if (!cabinet_client_id || !contact_name || !email || !mission_id) {
      return new Response(
        JSON.stringify({ error: 'Champs requis : cabinet_client_id, contact_name, email, mission_id' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Vérifier que le cabinet_client appartient à l'organisation de l'appelant
    const { data: cabinetClient } = await admin
      .from('cabinet_clients')
      .select('id, cabinet_id, client_org_id')
      .eq('id', cabinet_client_id)
      .single()

    if (!cabinetClient || cabinetClient.cabinet_id !== callerProfile.organization_id) {
      return new Response(
        JSON.stringify({ error: 'Client non trouvé dans votre organisation' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!cabinetClient.client_org_id) {
      return new Response(
        JSON.stringify({ error: 'Client non initialisé (organisation manquante). Recréez le client.' }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // URL d'onboarding : domaine marque blanche du cabinet si actif, sinon générique.
    const siteUrl = await resolveCabinetSiteUrl(admin, cabinetClient.cabinet_id)

    // Vérifier que la mission appartient au cabinet ET concerne ce client : sinon un contact
    // d'un client obtiendrait l'accès à la mission d'un autre.
    const { data: mission } = await admin
      .from('missions')
      .select('id, cabinet_id, client_id')
      .eq('id', mission_id)
      .single()

    if (!mission || mission.cabinet_id !== callerProfile.organization_id) {
      return new Response(
        JSON.stringify({ error: 'Mission non trouvée dans votre organisation' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    if (mission.client_id !== cabinetClient.client_org_id) {
      return new Response(
        JSON.stringify({ error: 'Cette mission ne concerne pas ce client' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Chercher si le contact existe déjà dans client_portal_contacts
    const { data: existingContacts } = await admin
      .from('client_portal_contacts')
      .select('id, user_id, portal_status')
      .eq('client_org_id', cabinetClient.client_org_id) // RFC 0007 P2 : org auditée unifiée
      .eq('email', email)
      .limit(1)

    let contactId: string
    let userId: string | null = null
    let isNewUser = false
    // Le lien de mot de passe (jeton maison) sert UNIQUEMENT à composer l'email :
    // il n'est jamais renvoyé dans la réponse HTTP (séparation des tâches — un
    // auditeur ne doit pas pouvoir récupérer le jeton du client et poser son mdp).
    let inviteLink: string | null = null
    let emailSent = false

    if (existingContacts && existingContacts.length > 0) {
      // Contact existe déjà
      contactId = existingContacts[0].id
      userId = existingContacts[0].user_id

      if (!userId) {
        // Contact existe mais pas encore de compte Auth — le créer
        isNewUser = true
      }
    } else {
      // Créer le contact
      const { data: newContact, error: contactError } = await admin
        .from('client_portal_contacts')
        .insert({
          client_org_id: cabinetClient.client_org_id, // RFC 0007 P2 : org auditée unifiée
          contact_name,
          email,
          phone: phone ?? null,
          job_title: job_title ?? null,
          portal_status: 'pending',
        })
        .select('id')
        .single()

      if (contactError || !newContact) {
        console.error('[invite-client] create contact:', contactError?.message)
        return new Response(
          JSON.stringify({ error: 'Erreur lors de la création du contact' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      contactId = newContact.id
      isNewUser = true
    }

    // Créer le compte Auth si nécessaire
    if (isNewUser) {
      // Vérifier si un user Auth existe déjà avec cet email (multi-cabinet)
      const { data: existingAuthUsers } = await admin.auth.admin.listUsers()
      const existingAuth = existingAuthUsers?.users?.find(u => u.email === email)

      if (existingAuth) {
        // User Auth existe (autre cabinet). Chercher le profil users
        const { data: existingProfile } = await admin
          .from('users')
          .select('id')
          .eq('auth_id', existingAuth.id)
          .single()

        if (existingProfile) {
          userId = existingProfile.id
        }
      }

      if (!userId) {
        // Créer un nouveau user Auth avec un mot de passe temporaire
        const tempPassword = crypto.randomUUID()
        const { data: authUser, error: createError } = await admin.auth.admin.createUser({
          email,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { full_name: contact_name, is_client: true },
        })

        if (createError) {
          console.error('[invite-client] createUser:', createError.message)
          return new Response(
            // Message neutre : ne pas confirmer l'existence d'un compte (anti-énumération inter-tenant).
            JSON.stringify({ error: 'Impossible de créer un compte avec cette adresse email.' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

        // Créer le profil dans public.users
        const nameParts = contact_name.trim().split(/\s+/)
        const firstName = nameParts[0] ?? contact_name
        const lastName = nameParts.slice(1).join(' ') || '-'

        const { data: newUser, error: userError } = await admin
          .from('users')
          .insert({
            auth_id: authUser.user.id,
            organization_id: callerProfile.organization_id,
            email,
            first_name: firstName,
            last_name: lastName,
            phone: phone ?? null,
            job_title: job_title ?? null,
            role: 'client',
            client_org_id: cabinetClient.client_org_id, // organizations.id depuis 00219, pas l'id de la fiche
          })
          .select('id')
          .single()

        if (userError || !newUser) {
          console.error('[invite-client] insert user:', userError?.message)
          await admin.auth.admin.deleteUser(authUser.user.id)
          return new Response(
            JSON.stringify({ error: 'Erreur lors de la création du profil' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

        userId = newUser.id

        // Lien de définition de mot de passe (jeton maison, 24 h) — immunisé aux scanners.
        const tokenRes = await createSetupToken(admin, { userId: newUser.id as string, purpose: 'invite', ttlHours: 24 })
        inviteLink = 'error' in tokenRes ? null : buildSetupLink(siteUrl, tokenRes.raw)
      }

      // Lier le user_id au contact et passer en status invited
      await admin
        .from('client_portal_contacts')
        .update({
          user_id: userId,
          portal_status: 'invited',
          invited_at: new Date().toISOString(),
        })
        .eq('id', contactId)
    }

    // Créer l'accès mission (upsert pour éviter les doublons)
    const { error: accessError } = await admin
      .from('client_mission_access')
      .upsert({
        contact_id: contactId,
        mission_id,
        permission: permission ?? 'contributor',
        granted_by: callerProfile.id,
      }, { onConflict: 'contact_id,mission_id' })

    if (accessError) {
      console.error('[invite-client] upsert access:', accessError.message)
      return new Response(
        JSON.stringify({ error: 'Erreur lors de l\'attribution de l\'accès' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Toujours envoyer un email (même si le user existe déjà)
    if (!inviteLink && userId) {
      // Utilisateur existant : lien de définition de mot de passe (jeton maison, 24 h).
      const tokenRes = await createSetupToken(admin, { userId, purpose: 'invite', ttlHours: 24 })
      inviteLink = 'error' in tokenRes ? null : buildSetupLink(siteUrl, tokenRes.raw)
    }

    if (inviteLink) {
      const { data: missionData } = await admin.from('missions').select('name').eq('id', mission_id).single()
      const { data: cabinetData } = await admin.from('organizations').select('name').eq('id', callerProfile.organization_id).single()

      const branding = await loadCabinetEmailBranding(admin, callerProfile.organization_id)
      const cabinetName = (cabinetData?.name as string) ?? 'Cabinet d\'audit'
      const missionTitle = (missionData?.name as string) ?? 'Mission d\'audit'

      const emailResult = await sendEmail({
        to: email,
        subject: `Invitation au portail client — ${missionTitle}`,
        html: clientInviteTemplate({
          contactName: contact_name,
          cabinetName,
          missionTitle,
          inviteLink,
          branding,
        }),
        from: buildEmailFrom(branding),
        replyTo: branding?.supportEmail ?? undefined,
      })

      if (emailResult.error) {
        console.error('[invite-client] email error:', emailResult.error)
      } else {
        emailSent = true
        console.log('[invite-client] email sent:', emailResult.id)
      }
    }

    await logActivity(admin, {
      organizationId: callerProfile.organization_id, actorUserId: callerProfile.id,
      action: 'portal.client_invited', targetType: 'portal_contact', targetId: contactId,
      targetLabel: contact_name,
      summary: `Accès portail client accordé : ${contact_name}`,
    })

    return new Response(
      JSON.stringify({
        success: true,
        contact_id: contactId,
        user_id: userId,
        is_new_user: isNewUser,
        email_sent: emailSent,
      }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur interne'
    console.error('[invite-client] unexpected:', message)
    return new Response(
      JSON.stringify({ error: 'Erreur interne' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
