/**
 * Contrôle de la double authentification (AAL2) pour les Edge Functions.
 *
 * Le client service_role contourne les règles `is_aal2()` de la base : chaque fonction
 * appelée avec le jeton d'un utilisateur doit donc le vérifier elle-même. Actif quand
 * MFA_ENFORCE=on. Le jeton n'est que décodé ici : l'appelant DOIT aussi le valider
 * avec auth.getUser().
 */
const MESSAGE = 'Authentification à deux facteurs requise'

interface Claims { aal?: unknown; amr?: unknown }

function readClaims(token: string): Claims | null {
  try {
    const payload = token.split('.')[1]
    if (!payload) return null
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return typeof claims === 'object' && claims !== null ? claims : null
  } catch { return null }
}

/** Vrai si la double authentification est exigée et que ce jeton ne l'a pas passée. */
export function mfaMissing(token: string): boolean {
  return Deno.env.get('MFA_ENFORCE') === 'on' && readClaims(token)?.aal !== 'aal2'
}

/** Réponse 401 prête à renvoyer si la double authentification manque, sinon null. */
export function mfaRefusal(token: string, corsHeaders: Record<string, string>): Response | null {
  if (!mfaMissing(token)) return null
  return new Response(JSON.stringify({ error: MESSAGE }), {
    status: 401,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

/** Vrai si la session vient d'un lien reçu par e-mail (invitation, mot de passe oublié). */
export function isEmailLinkSession(token: string): boolean {
  const amr = readClaims(token)?.amr
  return Array.isArray(amr) && amr.some((m: { method?: unknown }) => m?.method === 'otp' || m?.method === 'recovery')
}
