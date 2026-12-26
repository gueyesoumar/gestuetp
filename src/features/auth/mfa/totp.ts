// Logique TOTP sans React ni client Supabase : testable isolément.

interface MfaError { message: string; status?: number }

// Sous-ensemble de `supabase.auth.mfa` utilisé pour vérifier un code.
export interface TotpVerifier {
  challenge: (p: { factorId: string }) => Promise<{ data: { id: string } | null; error: MfaError | null }>
  verify: (p: { factorId: string; challengeId: string; code: string }) => Promise<{ error: MfaError | null }>
}

export type TotpCheck = 'valid' | 'invalid' | 'unavailable'

const TOO_MANY_REQUESTS = 429

// Essaie le code sur chaque authentificateur : seul celui dont le secret l'a
// généré l'accepte. `invalid` = au moins un essai réel et aucun accepté ;
// `unavailable` = rien n'a pu être vérifié, ou limite de tentatives atteinte.
export async function checkTotpCode(mfa: TotpVerifier, factorIds: string[], code: string): Promise<TotpCheck> {
  let checked = false
  for (const factorId of factorIds) {
    const { data: ch, error: e1 } = await mfa.challenge({ factorId })
    if (e1 || !ch) {
      console.error('MFA challenge:', e1?.message ?? 'inconnu')
      if (e1?.status === TOO_MANY_REQUESTS) return 'unavailable'
      continue
    }
    const { error: e2 } = await mfa.verify({ factorId, challengeId: ch.id, code })
    if (!e2) return 'valid'
    if (e2.status === TOO_MANY_REQUESTS) return 'unavailable'
    checked = true
  }
  return checked ? 'invalid' : 'unavailable'
}

// Émetteur affiché dans l'app d'authentification. Les sites de test sont signalés :
// un même compte peut exister en production, avec un autre secret.
export function mfaIssuer(edition: 'regul' | 'comply', hostname: string): string {
  const base = edition === 'regul' ? 'Gëstu Regul' : 'Gëstu ETP'
  return /^test[.-]/i.test(hostname) ? `${base} (test)` : base
}
