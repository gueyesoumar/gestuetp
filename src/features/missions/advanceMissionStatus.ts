import { supabase } from '../../lib/supabase'
import type { MissionStatus } from '../../types/database.types'

/**
 * Fait avancer une mission depuis le navigateur. Seules deux transitions y sont permises
 * (migration 00380) : scoping -> planning et fieldwork -> internal_review.
 * false si rien n'a changé : la base filtre sans erreur une mission non modifiable.
 */
export async function advanceMissionStatus(missionId: string, from: MissionStatus, to: MissionStatus): Promise<boolean> {
  const { data, error } = await supabase
    .from('missions')
    .update({ status: to })
    .eq('id', missionId).eq('status', from)
    .select('id')
  if (error) { console.error('[advanceMissionStatus]', error.message); return false }
  return (data ?? []).length > 0
}
