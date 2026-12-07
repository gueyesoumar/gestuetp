import { EVIDENCE_EXPIRY_WARNING_DAYS } from '../../../lib/constants'

export type ValidityStatus = 'none' | 'valid' | 'soon' | 'expired'

const DAY_MS = 86_400_000

/** Statut d'une preuve selon sa fin de validité (documents.valid_until, L3). */
export function validityStatus(validUntil: string | null | undefined, today: Date = new Date()): ValidityStatus {
  if (!validUntil) return 'none'
  const todayIso = today.toISOString().slice(0, 10)
  if (validUntil < todayIso) return 'expired'
  const days = (Date.parse(validUntil) - Date.parse(todayIso)) / DAY_MS
  return days <= EVIDENCE_EXPIRY_WARNING_DAYS ? 'soon' : 'valid'
}

export const VALIDITY_LABEL: Record<ValidityStatus, string> = {
  none: 'Sans échéance',
  valid: 'Valide',
  soon: 'Expire bientôt',
  expired: 'Expirée',
}

export const VALIDITY_CLASS: Record<ValidityStatus, string> = {
  none: 'bg-gray-100 text-gray-500',
  valid: 'bg-forest-50 text-forest-900',
  soon: 'bg-gold-50 text-gold-600',
  expired: 'bg-red-50 text-red-700',
}
