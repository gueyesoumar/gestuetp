import { useState, useEffect, useMemo, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../hooks/useAuth'
import { useOrgRoles } from '../../hooks/useOrgRoles'
import { isGroupOrg } from '../../lib/organization-utils'
import { useEdition } from '../edition/EditionContext'
import { useFrameworks } from '../frameworks/useFrameworks'
import { useCabinetClients } from '../clients/useCabinetClients'
import { useMembers } from '../members/useMembers'
import { useSubsidiaries } from '../group-module/useSubsidiaries'
import { useFrameworkDomains } from './useFrameworkDomains'
import { useCreateMission } from './useCreateMission'
import { useMissionReprise } from './reprise/useMissionReprise'
import { useFieldValidation, required } from '../../hooks/useFieldValidation'
import type { MissionKind } from '../../types/database.types'

/**
 * État + logique du wizard de création de mission (Comply). Extrait de la page
 * pour garder le composant < 150 lignes (CLAUDE.md §2) et isoler la logique.
 */
export function useMissionCreateForm() {
  const { profile } = useAuth()
  const { hasCapability } = useEdition()
  const { frameworks, loading: fwLoading } = useFrameworks()
  const { clients, loading: clientsLoading, refetch: refetchClients } = useCabinetClients()
  const { members, loading: membersLoading } = useMembers()
  const { subsidiaries, loading: subsLoading } = useSubsidiaries()
  const { createMission, creating } = useCreateMission()

  const [kind, setKind] = useState<MissionKind>('audit')
  const [groupAvailable, setGroupAvailable] = useState(false)
  const [groupResolved, setGroupResolved] = useState(false)
  const [selfOrgName, setSelfOrgName] = useState('')
  const [frameworkId, setFrameworkId] = useState('')
  const [clientId, setClientId] = useState('')
  const [subsidiaryId, setSubsidiaryId] = useState('')
  const [missionName, setMissionName] = useState('')
  const [nameDirty, setNameDirty] = useState(false)
  const [associateId, setAssociateId] = useState('')
  const [leadAuditorId, setLeadAuditorId] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [scopeControlIds, setScopeControlIds] = useState<Set<string>>(new Set())
  const [workflowTemplateId, setWorkflowTemplateId] = useState('')
  // Surcharge mission du consentement IA (RFC 0012, P2) : null = hériter du client.
  const [aiConsentOverride, setAiConsentOverride] = useState<boolean | null>(null)
  // Surcharge mission de l'anonymisation IA (RFC 0012, P4) : null = hériter du client.
  const [aiAnonymizeOverride, setAiAnonymizeOverride] = useState<boolean | null>(null)

  const isSupervision = kind === 'continuous_supervision'
  // Édition Entreprise (RFC 0013 B5) : pas de portail client → l'org s'audite
  // elle-même. Mission réflexive (client = cabinet), sans sélection de cible.
  const isReflexive = !hasCapability('client_portal') && !isSupervision

  const startDate = useFieldValidation('', required('Date de début requise.'))
  const endDate = useFieldValidation('', (v) => {
    if (!v) return 'Date de fin requise.'
    if (startDate.value && v < startDate.value) return 'La date de fin doit être postérieure à la date de début.'
    return null
  })

  const { domains, loading: domainsLoading } = useFrameworkDomains(frameworkId || undefined)

  // Spinner UNIQUEMENT au premier chargement + résolution du type d'org (groupe ?),
  // pour éviter que le wizard démonte (refetch client) ou décale ses étapes
  // (apparition tardive de l'étape Engagement).
  const [everLoaded, setEverLoaded] = useState(false)
  useEffect(() => {
    if (!fwLoading && !clientsLoading && !membersLoading) setEverLoaded(true)
  }, [fwLoading, clientsLoading, membersLoading])
  const loading = !everLoaded || !groupResolved

  // P0.1 (RFC 0007) : rôle « groupe » dérivé du graphe, en OR avec le legacy.
  const { graphIsGroup } = useOrgRoles(profile?.organization_id)
  useEffect(() => { if (graphIsGroup) setGroupAvailable(true) }, [graphIsGroup])

  // Org de type groupe -> autorise la supervision continue.
  useEffect(() => {
    if (!profile?.organization_id) { setGroupResolved(true); return }
    const ac = new AbortController()
    supabase
      .from('organizations')
      .select('types, name')
      .eq('id', profile.organization_id)
      .abortSignal(ac.signal)
      .single()
      .then(({ data }) => {
        if (ac.signal.aborted) return
        if (data?.types && isGroupOrg({ types: data.types as string[] })) setGroupAvailable(true)
        if (data?.name) setSelfOrgName(data.name as string)
        setGroupResolved(true)
      })
    return () => ac.abort()
  }, [profile?.organization_id])

  const selectedFramework = useMemo(() => frameworks.find((f) => f.id === frameworkId) ?? null, [frameworks, frameworkId])
  const selectedClient = useMemo(() => clients.find((c) => c.id === clientId) ?? null, [clients, clientId])
  const selectedSubsidiary = useMemo(() => subsidiaries.find((s) => s.id === subsidiaryId) ?? null, [subsidiaries, subsidiaryId])
  // Cible de la mission : self (Entreprise), filiale (supervision continue) ou client (audit).
  const targetName = isReflexive ? selfOrgName : isSupervision ? selectedSubsidiary?.name : selectedClient?.client_name
  const targetSelected = isReflexive ? true : isSupervision ? !!subsidiaryId : !!clientId
  // Organisation cible (= missions.client_id) pour proposer la reprise d'une mission clôturée (L1).
  const targetOrgId = isReflexive ? profile?.organization_id : isSupervision ? subsidiaryId : selectedClient?.client_org_id
  const reprise = useMissionReprise(targetOrgId, frameworkId)

  const allControlIds = useMemo(() => domains.flatMap((d) => d.controls.map((c) => c.id)), [domains])
  const totalFrameworkControls = allControlIds.length

  // Par défaut, tous les contrôles du référentiel sont retenus (aucune exclusion)
  // -> iso-comportement tant que l'utilisateur ne désélectionne rien.
  useEffect(() => {
    setScopeControlIds(new Set(allControlIds))
  }, [allControlIds])

  // Nom auto « Référentiel - Cible », tant que l'utilisateur ne l'a pas édité.
  useEffect(() => {
    if (nameDirty) return
    if (selectedFramework && targetName) {
      setMissionName(`${selectedFramework.name} - ${targetName}`)
    }
  }, [selectedFramework, targetName, nameDirty])

  const onMissionName = useCallback((v: string) => { setNameDirty(true); setMissionName(v) }, [])

  const toggleControl = useCallback((controlId: string) => {
    setScopeControlIds((prev) => {
      const next = new Set(prev)
      if (next.has(controlId)) next.delete(controlId)
      else next.add(controlId)
      return next
    })
  }, [])

  // Coche/décoche tous les contrôles d'un domaine : si tous retenus -> tout retirer, sinon tout ajouter.
  const toggleDomain = useCallback((domainId: string) => {
    const domain = domains.find((d) => d.id === domainId)
    if (!domain) return
    const ids = domain.controls.map((c) => c.id)
    setScopeControlIds((prev) => {
      const next = new Set(prev)
      const allIn = ids.every((id) => next.has(id))
      if (allIn) ids.forEach((id) => next.delete(id))
      else ids.forEach((id) => next.add(id))
      return next
    })
  }, [domains])

  const toggleMember = useCallback((id: string) => {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]))
  }, [])

  const allMemberIds = useMemo(
    () => [...new Set([associateId, leadAuditorId, ...memberIds].filter(Boolean))],
    [associateId, leadAuditorId, memberIds],
  )
  const teamSize = allMemberIds.length
  const totalControls = scopeControlIds.size
  const selectedDomains = useMemo(
    () => domains.filter((d) => d.controls.some((c) => scopeControlIds.has(c.id))).length,
    [domains, scopeControlIds],
  )
  // Membres habilités chef de mission (mirror du garde-fou serveur can_be_lead).
  const eligibleLeadIds = useMemo(
    () => new Set(members.filter((m) => (m.roles ?? []).some((r) => r.permissions?.can_be_lead)).map((m) => m.id)),
    [members],
  )

  const submit = useCallback(
    () =>
      createMission({
        name: missionName,
        description: '',
        ...(isReflexive ? { reflexive: true } : isSupervision ? { assujetti_org_id: subsidiaryId } : { cabinet_client_id: clientId }),
        framework_id: frameworkId,
        lead_auditor_id: leadAuditorId,
        associate_id: associateId,
        start_date: startDate.value,
        end_date: endDate.value,
        member_ids: allMemberIds,
        kind,
        scope_control_ids: [...scopeControlIds],
        workflow_template_id: workflowTemplateId || undefined,
        ai_consent_override: aiConsentOverride,
        ai_anonymize_override: aiAnonymizeOverride,
        ...reprise.payload,
      }),
    [missionName, isReflexive, isSupervision, subsidiaryId, clientId, frameworkId, leadAuditorId, associateId, startDate.value, endDate.value, allMemberIds, kind, scopeControlIds, workflowTemplateId, aiConsentOverride, aiAnonymizeOverride, reprise.payload, createMission],
  )

  return {
    frameworks, clients, members, subsidiaries, subsLoading, domains, domainsLoading, loading, creating, refetchClients,
    kind, setKind, groupAvailable, isSupervision, isReflexive, selfOrgName, frameworkId, setFrameworkId,
    clientId, setClientId, subsidiaryId, setSubsidiaryId,
    missionName, onMissionName, associateId, setAssociateId, leadAuditorId, setLeadAuditorId,
    memberIds, toggleMember, scopeControlIds, toggleControl, toggleDomain, startDate, endDate,
    workflowTemplateId, setWorkflowTemplateId,
    aiConsentOverride, setAiConsentOverride,
    aiAnonymizeOverride, setAiAnonymizeOverride,
    selectedFramework, selectedClient, selectedSubsidiary, targetName, targetSelected, reprise,
    allMemberIds, teamSize, totalControls, totalFrameworkControls, selectedDomains, eligibleLeadIds, submit,
  }
}
