import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

/**
 * « interactive » : demande d'une personne, soumise au budget et à la limite horaire.
 * « automatic »   : étape déclenchée par une autre (lecture d'un document), budget seulement.
 * « none »        : aucun jeton consommé (simple dépôt de fichier).
 */
export type AiUsage = 'interactive' | 'automatic' | 'none'
export type AiLimitReason = 'ai_budget_reached' | 'ai_rate_limited' | 'ai_limit_unavailable'

/** Messages pour les fonctions qui répondent par une erreur plutôt que par `skipped_reason`. */
export const AI_LIMIT_MESSAGES: Record<AiLimitReason, string> = {
  ai_budget_reached: "Le budget d'IA du mois est atteint pour votre organisation. Vous pouvez continuer manuellement.",
  ai_rate_limited: "Vous avez lancé beaucoup de demandes d'IA. Réessayez dans une heure.",
  ai_limit_unavailable: "L'IA est momentanément indisponible. Réessayez plus tard.",
}

/** Renvoie null si l'appel est permis. Refuse si le budget ne peut pas être lu. */
export async function checkAiLimit(
  admin: SupabaseClient, orgId: string | null | undefined, userId: string | null | undefined, usage: AiUsage,
): Promise<AiLimitReason | null> {
  if (usage === 'none') return null
  const { data, error } = await admin.rpc('ai_usage_gate', {
    p_org: orgId ?? null, p_user: userId ?? null, p_automatic: usage === 'automatic',
  })
  if (error) console.error('[ai-budget]', error.message)
  if (data === 'ok') return null
  if (data === 'budget_reached') return 'ai_budget_reached'
  if (data === 'rate_limited') return 'ai_rate_limited'
  return 'ai_limit_unavailable'
}
