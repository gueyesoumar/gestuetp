import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../hooks/useToast'
import { writeErrorMessage } from '../../lib/writeError'
import type { PolicyVersion } from '../../types/database.types'

/** Versions d'une politique + URL signée (fichier privé) + scellement d'approbation. */
export function usePolicyDetail(policyId: string): {
  versions: PolicyVersion[]
  loading: boolean
  refresh: () => void
  signedUrl: (path: string) => Promise<string | null>
  approve: () => Promise<boolean>
} {
  const toast = useToast()
  const [versions, setVersions] = useState<PolicyVersion[]>([])
  const [loading, setLoading] = useState(true)
  const [key, setKey] = useState(0)

  useEffect(() => {
    const ac = new AbortController()
    setLoading(true)
    supabase.from('policy_versions').select('*').eq('policy_id', policyId)
      .order('created_at', { ascending: false }).abortSignal(ac.signal)
      .then(({ data, error }) => {
        if (ac.signal.aborted) return
        if (error) { console.error('[usePolicyDetail]', error.message); setLoading(false); return }
        setVersions((data ?? []) as PolicyVersion[])
        setLoading(false)
      })
    return () => ac.abort()
  }, [policyId, key])

  const refresh = useCallback((): void => setKey((k) => k + 1), [])

  const signedUrl = useCallback(async (path: string): Promise<string | null> => {
    const { data, error } = await supabase.storage.from('policy-documents').createSignedUrl(path, 120)
    if (error) { console.error('[signedUrl]', error.message); return null }
    return data?.signedUrl ?? null
  }, [])

  // La base scelle la version courante et pose l'auteur et la date (migration 00384).
  const approve = useCallback(async (): Promise<boolean> => {
    const { data, error } = await supabase.from('policies').update({ status: 'approved' } as never).eq('id', policyId).select('id')
    if (error || !data?.length) {
      console.error('[approve policy]', error?.message ?? 'aucune ligne modifiée')
      toast.error(writeErrorMessage(error))
      return false
    }
    refresh()
    return true
  }, [policyId, refresh, toast])

  return { versions, loading, refresh, signedUrl, approve }
}
