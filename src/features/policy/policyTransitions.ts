import type { PolicyStatus } from '../../types/database.types'

/** Statuts proposés à l'écran, alignés sur guard_policy_writes (migration 00384), qui reste la règle. */
export function allowedPolicyStatuses(current: PolicyStatus, canManage: boolean, canApprove: boolean): PolicyStatus[] {
  const next: PolicyStatus[] = [current]
  if (canManage) next.push('draft', 'in_review', 'revision', 'retired')
  if (canApprove) next.push('approved')
  if (current === 'approved' && (canManage || canApprove)) next.push('published')
  return [...new Set(next)]
}
