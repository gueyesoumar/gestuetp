import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { invokeEdgeFunction } from '../../lib/invokeEdgeFunction'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import type { AuditCampaign, AuditCampaignInsert, CampaignStatus } from '../../types/database.types'

export interface CampaignSummary extends AuditCampaign {
  frameworkName: string
  totalEntities: number
  completedEntities: number
  avgScore: number
}

interface UseAuditCampaignsReturn {
  campaigns: CampaignSummary[]
  loading: boolean
  error: string | null
  createCampaign: (data: AuditCampaignInsert, entityIds: string[]) => Promise<string | null>
  creating: boolean
  updateStatus: (campaignId: string, status: CampaignStatus) => Promise<boolean>
  deleteCampaign: (campaignId: string, deleteMissions: boolean) => Promise<boolean>
  deleting: boolean
  refetch: () => void
}

export function useAuditCampaigns(): UseAuditCampaignsReturn {
  const { profile } = useAuth()
  const toast = useToast()
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const refetch = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    if (!profile?.organization_id) { setLoading(false); return }
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    const fetchData = async (): Promise<void> => {
      // 1. Fetch campaigns
      const { data: campRaw, error: campErr } = await supabase
        .from('audit_campaigns')
        .select('*')
        .eq('organization_id', profile.organization_id)
        .order('period_start', { ascending: false })
        .abortSignal(controller.signal)

      if (controller.signal.aborted) return
      if (campErr) {
        setError('Impossible de charger les campagnes.')
        setLoading(false)
        return
      }

      const campData = (campRaw ?? []) as unknown as AuditCampaign[]
      if (campData.length === 0) {
        setCampaigns([])
        setLoading(false)
        return
      }

      // 2. Fetch framework names
      const fwIds = [...new Set(campData.map((c) => c.framework_id))]
      const { data: fwData } = await supabase
        .from('frameworks')
        .select('id, name')
        .in('id', fwIds)
        .abortSignal(controller.signal)

      if (controller.signal.aborted) return
      const fwMap = new Map((fwData ?? []).map((f) => [f.id, f.name]))

      // 3. Fetch missions linked to campaigns for stats
      const campIds = campData.map((c) => c.id)
      const { data: missionData } = await supabase
        .from('missions')
        .select('id, campaign_id, client_id, status')
        .in('campaign_id', campIds)
        .abortSignal(controller.signal)

      if (controller.signal.aborted) return

      // 4. Fetch assessment scores for completed missions
      const completedMissionIds = (missionData ?? [])
        .filter((m) => m.status === 'closure' || m.status === 'client_review' || m.status === 'internal_review')
        .map((m) => m.id)

      let scoresByMission = new Map<string, number>()
      if (completedMissionIds.length > 0) {
        const { data: assessments } = await supabase
          .from('control_assessments')
          .select('mission_id, status')
          .in('mission_id', completedMissionIds)
          .abortSignal(controller.signal)

        if (controller.signal.aborted) return

        // Group by mission, compute score
        const missionTotals = new Map<string, { total: number; approved: number }>()
        for (const a of assessments ?? []) {
          const entry = missionTotals.get(a.mission_id) ?? { total: 0, approved: 0 }
          entry.total++
          if (a.status === 'approved') entry.approved++
          missionTotals.set(a.mission_id, entry)
        }
        for (const [mid, { total, approved }] of missionTotals) {
          scoresByMission.set(mid, total > 0 ? Math.round((approved / total) * 100) : 0)
        }
      }

      // 5. Build summaries
      const results: CampaignSummary[] = campData.map((camp) => {
        const campMissions = (missionData ?? []).filter((m) => m.campaign_id === camp.id)
        const entityIds = new Set(campMissions.map((m) => m.client_id))
        const completedMissions = campMissions.filter((m) =>
          m.status === 'closure' || m.status === 'client_review' || m.status === 'internal_review'
        )

        const scores = completedMissions
          .map((m) => scoresByMission.get(m.id))
          .filter((s): s is number => s !== undefined)
        const avgScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0

        return {
          ...camp,
          frameworkName: fwMap.get(camp.framework_id) ?? '',
          totalEntities: entityIds.size,
          completedEntities: new Set(completedMissions.map((m) => m.client_id)).size,
          avgScore,
        }
      })

      setCampaigns(results)
      setLoading(false)
    }

    fetchData()
    return () => controller.abort()
  }, [profile?.organization_id, refreshKey])

  // Création et suppression par Edge Function : les missions ne s'écrivent plus depuis le
  // navigateur (migration 00380). L'organisation est déduite de la session côté serveur.
  const createCampaign = useCallback(async (data: AuditCampaignInsert, entityIds: string[]): Promise<string | null> => {
    setCreating(true)
    const res = await invokeEdgeFunction<{ campaign_id: string }>('manage-campaign', {
      action: 'create', name: data.name, framework_id: data.framework_id, period_label: data.period_label,
      period_start: data.period_start, period_end: data.period_end, entity_ids: entityIds,
    })
    setCreating(false)
    if (!res.ok || !res.data) {
      toast.error(res.error ?? 'Création de la campagne impossible')
      return null
    }
    refetch()
    return res.data.campaign_id
  }, [refetch, toast])

  const updateStatus = useCallback(async (campaignId: string, status: CampaignStatus): Promise<boolean> => {
    const { error: err } = await supabase
      .from('audit_campaigns')
      .update({ status } as never)
      .eq('id', campaignId)

    if (err) {
      console.error('updateCampaignStatus:', err.message)
      return false
    }
    refetch()
    return true
  }, [refetch])

  const [deleting, setDeleting] = useState(false)

  const deleteCampaign = useCallback(async (campaignId: string, deleteMissions: boolean): Promise<boolean> => {
    setDeleting(true)
    const res = await invokeEdgeFunction('manage-campaign', {
      action: 'delete', campaign_id: campaignId, delete_missions: deleteMissions,
    })
    setDeleting(false)
    if (!res.ok) {
      toast.error(res.error ?? 'Suppression de la campagne impossible')
      return false
    }
    toast.success('Campagne supprimée')
    refetch()
    return true
  }, [refetch, toast])

  return { campaigns, loading, error, createCampaign, creating, updateStatus, deleteCampaign, deleting, refetch }
}
