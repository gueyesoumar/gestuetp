// Motifs de court-circuit renvoyés par le pipeline ai-gate (RFC 0012, P2) et leur
// message utilisateur. Centralisé pour un libellé cohérent sur tous les appelants IA.

export type AiSkipReason =
  | 'cabinet_ai_disabled' | 'consent_required' | 'blocked'
  | 'ai_budget_reached' | 'ai_rate_limited' | 'ai_limit_unavailable'
  | string

export interface AiSkipNotice {
  tone: 'info' | 'warning' | 'blocked'
  title: string
  message: string
}

/** true si la réponse edge est un court-circuit du pipeline (rien n'a été envoyé au modèle). */
export function isAiSkip(reason: unknown): reason is AiSkipReason {
  return typeof reason === 'string' && reason.length > 0
}

export function aiSkipNotice(reason: AiSkipReason): AiSkipNotice {
  switch (reason) {
    case 'cabinet_ai_disabled':
      return {
        tone: 'info',
        title: 'IA désactivée pour ce cabinet',
        message: "Aucune donnée n'est transmise au modèle. Réactivez l'IA dans Réglages → Organisation.",
      }
    case 'consent_required':
      return {
        tone: 'warning',
        title: 'Accord du client requis',
        message: "Ce contenu est de sensibilité élevée : le client doit consentir à l'analyse IA. Activez le consentement sur la fiche client (ou surchargez la mission).",
      }
    case 'blocked':
      return {
        tone: 'blocked',
        title: 'Envoi bloqué',
        message: 'Un secret (clé, mot de passe...) a été détecté dans le contenu. Il ne peut pas être transmis au modèle. Retirez-le du document avant de réessayer.',
      }
    case 'ai_budget_reached':
      return {
        tone: 'warning',
        title: 'Budget IA du mois atteint',
        message: "Votre organisation a utilisé son budget d'IA pour ce mois. Vous pouvez continuer manuellement.",
      }
    case 'ai_rate_limited':
      return {
        tone: 'info',
        title: 'Trop de demandes',
        message: "Vous avez lancé beaucoup de demandes d'IA. Réessayez dans une heure ou continuez manuellement.",
      }
    case 'ai_limit_unavailable':
      return {
        tone: 'info',
        title: 'IA momentanément indisponible',
        message: "Le budget d'IA n'a pas pu être vérifié. Réessayez plus tard ou continuez manuellement.",
      }
    default:
      return {
        tone: 'info',
        title: 'Analyse IA indisponible',
        message: "L'analyse IA n'a pas pu être lancée pour ce contenu.",
      }
  }
}
