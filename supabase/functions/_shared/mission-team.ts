import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { ACCESS_DENIED, sameCabinet, type CallerProfile } from './auth.ts'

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

export type TeamCheck = { ok: true; cabinetId: string } | { ok: false; status: number; message: string }

/** Réserve une mission à son équipe : personnel du même cabinet, membre de la mission. */
export async function requireMissionTeam(admin: SupabaseClient, caller: CallerProfile, missionId: string): Promise<TeamCheck> {
  if (caller.role === 'client') return { ok: false, status: 403, message: 'Accès refusé' }
  const { data, error } = await admin
    .from('missions').select('id, cabinet_id, lead_auditor_id, associate_id').eq('id', missionId).maybeSingle()
  if (error) console.error('[mission-team]', error.message)
  if (!data) return { ok: false, status: 404, message: 'Mission introuvable' }
  // Client Supabase non typé : la forme est celle du select ci-dessus.
  const mission = data as MissionTeam & { cabinet_id: string | null }
  if (!mission.cabinet_id || !sameCabinet(caller, mission.cabinet_id)) return { ok: false, status: 403, message: ACCESS_DENIED }
  if (!(await isInMissionTeam(admin, caller.id, mission))) return { ok: false, status: 403, message: NOT_IN_TEAM }
  return { ok: true, cabinetId: mission.cabinet_id }
}
