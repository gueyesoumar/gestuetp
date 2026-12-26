import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

interface MissionTeam { id: string; lead_auditor_id: string | null; associate_id: string | null }

export const NOT_IN_TEAM = "Vous ne faites pas partie de l'équipe de cette mission."

/** Vrai si l'utilisateur est chef de mission, associé ou membre de l'équipe. Faux en cas d'erreur. */
export async function isInMissionTeam(admin: SupabaseClient, userId: string, mission: MissionTeam): Promise<boolean> {
  if (mission.lead_auditor_id === userId || mission.associate_id === userId) return true
  const { data, error } = await admin
    .from('mission_members').select('id').eq('mission_id', mission.id).eq('user_id', userId).limit(1)
  if (error) {
    console.error('[mission-team]', error.message)
    return false
  }
  return (data ?? []).length > 0
}
