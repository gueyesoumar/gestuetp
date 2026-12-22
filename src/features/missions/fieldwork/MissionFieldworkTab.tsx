import { useMemo, useState, useCallback } from 'react'
import { ArrowLeft, Keyboard, RotateCcw } from 'lucide-react'
import { useAuth } from '../../../hooks/useAuth'
import { useAuditorAssessments } from '../useAuditorAssessments'
import { useReviewAssessments } from '../useReviewAssessments'
import { useFieldworkState } from './useFieldworkState'
import { useFieldworkShortcuts } from './useFieldworkShortcuts'
import { FieldworkSidebar } from './FieldworkSidebar'
import { ControlWorkArea } from './ControlWorkArea'
import { ShortcutsHelpModal } from './ShortcutsHelpModal'
import { RightRail } from './right-rail/RightRail'
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner'
import { ErrorAlert } from '../../../components/ui/ErrorAlert'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { useToast } from '../../../hooks/useToast'
import {
  FieldworkProgressBanner,
  FieldworkLaunchReviewBanner,
  FieldworkTransitionBanner,
} from './FieldworkProgressBanner'
import { FieldworkPhaseRibbon } from './FieldworkPhaseRibbon'
import { FieldworkBulkToolbar } from './FieldworkBulkToolbar'
import { useMissionStatusEvents } from '../useMissionStatusEvents'
import { invokeEdgeFunction } from '../../../lib/invokeEdgeFunction'
import type { DomainWithControls } from '../../frameworks/useFrameworkDetail'
import { advanceMissionStatus } from '../advanceMissionStatus'
import type { MissionMemberRow, ControlAssignmentRow, MissionDetail } from '../useMissionDetail'

const RAIL_KEY = 'gestu:fieldwork-right-rail-open'

function readRailDefault(): boolean {
  try {
    const stored = localStorage.getItem(RAIL_KEY)
    if (stored !== null) return stored === 'true'
  } catch { /* ignore */ }
  return typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
}

interface MissionFieldworkTabProps {
  mission: MissionDetail
  domains: DomainWithControls[]
  members: MissionMemberRow[]
  assignments: ControlAssignmentRow[]
  onRefetch: () => void
}

export function MissionFieldworkTab({ mission, domains, members, assignments, onRefetch }: MissionFieldworkTabProps) {
  const { profile } = useAuth()
  const { assessments: myAssessments, loading, error, refetch } = useAuditorAssessments(mission.id)
  const { assessments: allSubmitted } = useReviewAssessments(mission.id)

  const isLead = profile?.id === mission.lead_auditor_user?.id
  const isAssociate = profile?.id === mission.associate_user?.id
  const isLeadOrAssociate = isLead || isAssociate

  // For lead/associate: merge own + submitted by others. For auditor: own only.
  const assessments = useMemo(() => {
    if (!isLeadOrAssociate) return myAssessments
    const ids = new Set(myAssessments.map((a) => a.id))
    const merged = [...myAssessments]
    for (const a of allSubmitted) {
      if (!ids.has(a.id)) {
        merged.push(a as unknown as typeof myAssessments[0])
        ids.add(a.id)
      }
    }
    return merged
  }, [myAssessments, allSubmitted, isLeadOrAssociate])

  const toast = useToast()
  const { events: statusEvents } = useMissionStatusEvents(mission.id)
  const latestReturn = useMemo(() => {
    const returns = statusEvents.filter((e) => e.event_type === 'returned_to_fieldwork')
    return returns.length > 0 ? returns[returns.length - 1] : null
  }, [statusEvents])
  const state = useFieldworkState(assessments, refetch, mission.workflow_version ?? 'audit')
  const [reviewTransition, setReviewTransition] = useState<string | null>(null)
  const [confirmLaunch, setConfirmLaunch] = useState(false)
  const [launching, setLaunching] = useState(false)
  // Sélection de masse (RFC UX Lot 3) — par control_id.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [confirmBulk, setConfirmBulk] = useState(false)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [railOpen, setRailOpen] = useState<boolean>(readRailDefault)
  const toggleRail = useCallback(() => {
    setRailOpen((prev) => {
      const next = !prev
      try { localStorage.setItem(RAIL_KEY, String(next)) } catch { /* ignore */ }
      return next
    })
  }, [])

  const totalControls = domains.reduce((sum, d) => sum + d.controls.length, 0)
  const totalAssigned = assignments.length
  const totalReference = totalAssigned > 0 ? totalAssigned : totalControls

  const submittedCount = assessments.filter((a) => a.status === 'submitted' || a.status === 'in_review' || a.status === 'approved').length
  const draftCount = assessments.filter((a) => a.status === 'draft').length
  const notStartedCount = totalReference - assessments.length
  const completionPct = totalReference > 0 ? (submittedCount / totalReference) * 100 : 0
  // Propose review when ≥50% submitted or all assigned done
  const canLaunchReview = isLeadOrAssociate && submittedCount > 0 && mission.status === 'fieldwork' && (completionPct >= 50 || notStartedCount === 0)

  const handleLaunchReview = useCallback(async () => {
    setLaunching(true)
    setReviewTransition(null)
    if (!(await advanceMissionStatus(mission.id, 'fieldwork', 'internal_review'))) {
      setReviewTransition('Erreur lors de la transition.')
      setLaunching(false)
      return
    }
    setLaunching(false)
    setConfirmLaunch(false)
    toast.success('Mission passée en revue interne')
    setReviewTransition('Mission passée en revue interne.')
    onRefetch()
  }, [mission.id, onRefetch, toast])

  // Contrôles éligibles au bulk « conforme » : mes brouillons/rejetés (control_id → assessment_id).
  const eligibleControlIds = useMemo(() => {
    const set = new Set<string>()
    for (const a of assessments) {
      if (a.auditor_id === profile?.id && (a.status === 'draft' || a.status === 'rejected')) set.add(a.control_id)
    }
    return set
  }, [assessments, profile?.id])

  const toggleSelect = useCallback((controlId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(controlId)) next.delete(controlId); else next.add(controlId)
      return next
    })
  }, [])

  const toggleDomain = useCallback((controlIds: string[]) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      const allSelected = controlIds.length > 0 && controlIds.every((id) => next.has(id))
      for (const id of controlIds) { if (allSelected) next.delete(id); else next.add(id) }
      return next
    })
  }, [])

  const clearSelection = useCallback(() => setSelectedIds(new Set()), [])

  const handleBulkSubmit = useCallback(async () => {
    const assessmentIds = assessments.filter((a) => selectedIds.has(a.control_id)).map((a) => a.id)
    if (assessmentIds.length === 0) return
    setBulkSaving(true)
    const res = await invokeEdgeFunction<{ submitted_count: number; results: { ok: boolean }[] }>(
      'submit-assessments-bulk', { assessment_ids: assessmentIds },
    )
    setBulkSaving(false)
    setConfirmBulk(false)
    if (!res.ok) { toast.error(res.error ?? 'Soumission impossible'); return }
    const submitted = res.data?.submitted_count ?? 0
    const skipped = (res.data?.results ?? []).filter((r) => !r.ok).length
    toast.success(
      `${submitted} contrôle${submitted > 1 ? 's' : ''} soumis${skipped > 0 ? `, ${skipped} ignoré${skipped > 1 ? 's' : ''}` : ''}`,
    )
    setSelectedIds(new Set())
    refetch()
    onRefetch()
  }, [assessments, selectedIds, toast, refetch, onRefetch])

  // Filter assignments: auditors see only their own, lead/associate see all
  const filteredAssignments = useMemo(() => {
    if (isLeadOrAssociate) return assignments
    if (!profile) return []
    return assignments.filter((a) => a.auditor_id === profile.id)
  }, [assignments, profile, isLeadOrAssociate])

  // Filter domains: only show domains with at least one assigned control for this user
  const filteredDomains = useMemo(() => {
    if (isLeadOrAssociate) return domains
    const assignedControlIds = new Set(filteredAssignments.map((a) => a.control_id))
    return domains
      .map((d) => ({ ...d, controls: d.controls.filter((c) => assignedControlIds.has(c.id)) }))
      .filter((d) => d.controls.length > 0)
  }, [domains, filteredAssignments, isLeadOrAssociate])

  // Compute selected assessment + reviewer role BEFORE any early return so hooks below stay above the rule-of-hooks line
  const selectedAssessment = assessments.find((a) => a.control_id === state.selectedId)
  const reviewerRole: 'lead' | 'associate' | 'none' = isLead ? 'lead' : isAssociate ? 'associate' : 'none'
  const isReviewerForSelected = isLeadOrAssociate && !!selectedAssessment && selectedAssessment.auditor_id !== profile?.id
  const selectedReviewAssessment = selectedAssessment ? allSubmitted.find((a) => a.id === selectedAssessment.id) : undefined
  const leadHasApprovedSelected = selectedReviewAssessment?.validations?.some(
    (v) => v.stage === 'lead_review' && v.decision === 'approved'
  ) ?? false

  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false)

  const canEditSelected = !!selectedAssessment && !isReviewerForSelected
    && (selectedAssessment.status === 'draft' || selectedAssessment.status === 'rejected')

  const triggerSave = useCallback(() => {
    if (!selectedAssessment || !canEditSelected) return
    void state.saveAssessment(selectedAssessment.id, {
      evidence_notes: selectedAssessment.evidence_notes ?? '',
      observations: selectedAssessment.observations ?? '',
      conformity_level: selectedAssessment.conformity_level ?? null,
    })
  }, [selectedAssessment, canEditSelected, state])

  const triggerSubmit = useCallback(() => {
    if (!selectedAssessment) return
    if (selectedAssessment.status === 'draft') {
      void state.submitAssessment(selectedAssessment.id)
    }
  }, [selectedAssessment, state])

  useFieldworkShortcuts({
    assessments,
    selectedId: state.selectedId,
    guidedStep: state.guidedStep,
    mode: state.mode,
    enabled: !isReviewerForSelected,
    onSelectControl: state.selectControl,
    onSetGuidedStep: state.setGuidedStep,
    onSave: triggerSave,
    onSubmit: triggerSubmit,
    onShowHelp: () => setShowShortcutsHelp(true),
  })

  if (loading) return <LoadingSpinner />
  if (error) return <ErrorAlert message={error} />
  if (!isLeadOrAssociate && filteredAssignments.length === 0 && assessments.length === 0) {
    return (
      <EmptyState
        title="Aucun contrôle affecté"
        description="Les contrôles vous seront affectés par le chef de mission dans l’onglet Planification."
      />
    )
  }

  return (
    <div>
      <FieldworkPhaseRibbon
        mission={mission}
        scopedTotal={totalReference}
        scopedDone={submittedCount}
      />
      {mission.status === 'fieldwork' && latestReturn && (
        <div className="flex items-start gap-3 p-4 mb-4 bg-amber-50 border border-amber-200 rounded-xl">
          <RotateCcw size={18} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-amber-800">
              Mission renvoy&eacute;e pour correction
              {latestReturn.actor_label ? ` par ${latestReturn.actor_label}` : ''}
            </p>
            {latestReturn.reason && (
              <p className="text-[13px] text-amber-900/80 mt-0.5 whitespace-pre-wrap leading-relaxed">
                {latestReturn.reason}
              </p>
            )}
          </div>
        </div>
      )}
      <FieldworkProgressBanner
        visible={!canLaunchReview && mission.status === 'fieldwork' && isLeadOrAssociate && totalReference > 0}
        submittedCount={submittedCount}
        totalReference={totalReference}
        draftCount={draftCount}
        notStartedCount={notStartedCount}
        completionPct={completionPct}
      />
      <FieldworkLaunchReviewBanner
        visible={canLaunchReview}
        submittedCount={submittedCount}
        totalReference={totalReference}
        draftCount={draftCount}
        notStartedCount={notStartedCount}
        onLaunch={() => setConfirmLaunch(true)}
      />
      <FieldworkTransitionBanner message={reviewTransition} />

      <ConfirmDialog
        open={confirmLaunch}
        title="Lancer la revue interne"
        confirmLabel="Lancer la revue"
        busy={launching}
        onConfirm={handleLaunchReview}
        onClose={() => setConfirmLaunch(false)}
        message={
          <>
            {submittedCount}/{totalReference} contrôles soumis
            {draftCount > 0 ? ` · ${draftCount} en brouillon` : ''}
            {notStartedCount > 0 ? ` · ${notStartedCount} non commencé${notStartedCount > 1 ? 's' : ''}` : ''}.
            <br />
            Les contrôles non soumis ne seront pas inclus dans la revue. Vous pourrez renvoyer la
            mission en Travaux si nécessaire.
          </>
        }
      />

      <ConfirmDialog
        open={confirmBulk}
        title="Marquer conforme & soumettre"
        confirmLabel="Marquer conforme & soumettre"
        busy={bulkSaving}
        onConfirm={handleBulkSubmit}
        onClose={() => setConfirmBulk(false)}
        message={
          <>
            {selectedIds.size} contrôle{selectedIds.size > 1 ? 's' : ''} sélectionné{selectedIds.size > 1 ? 's' : ''}.
            <br />
            Ceux qui n'ont <strong>aucun constat</strong> seront marqués <strong>Conformes</strong> (une note
            «&nbsp;Conforme, aucun écart identifié&nbsp;» est jointe) puis soumis. Ceux qui ont déjà des constats
            ou sont déjà soumis seront <strong>ignorés</strong>.
          </>
        }
      />

      {selectedIds.size > 0 && (
        <FieldworkBulkToolbar
          selectedCount={selectedIds.size}
          saving={bulkSaving}
          onClear={clearSelection}
          onSubmitConforme={() => setConfirmBulk(true)}
        />
      )}

      <div className="flex border border-gray-200 rounded-xl overflow-hidden bg-white" style={{ height: 'calc(100vh - 180px)', minHeight: '600px' }}>
        <div className="w-80 shrink-0 overflow-y-auto">
          <FieldworkSidebar
            domains={filteredDomains}
            assessments={assessments}
            members={members}
            selectedControlId={state.selectedId}
            onSelectControl={state.selectControl}
            selectedIds={selectedIds}
            selectableControlIds={eligibleControlIds}
            onToggleSelect={toggleSelect}
            onToggleDomain={toggleDomain}
          />
        </div>

        {selectedAssessment ? (
          <ControlWorkArea
            assessment={selectedAssessment}
            clientName={mission.client?.name ?? null}
            mode={state.mode}
            guidedStep={state.guidedStep}
            autoAdvance={state.autoAdvance}
            saving={state.saving}
            saveError={state.saveError}
            isReviewer={isReviewerForSelected}
            reviewerRole={reviewerRole}
            leadApproved={leadHasApprovedSelected}
            onModeChange={state.setMode}
            onGuidedStepChange={state.setGuidedStep}
            onToggleAutoAdvance={state.toggleAutoAdvance}
            onSave={state.saveAssessment}
            onSubmit={state.submitAssessment}
            onApprove={state.approveAssessment}
            onReject={state.rejectAssessment}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center bg-[#FAFAF8]">
            <div className="text-center max-w-sm px-6">
              <div className="w-12 h-12 rounded-full bg-forest-50 border border-forest-200 mx-auto mb-3 flex items-center justify-center">
                <ArrowLeft size={20} className="text-forest-700" />
              </div>
              <p className="text-sm font-semibold text-gray-700 mb-1">S&eacute;lectionnez un contr&ocirc;le</p>
              <p className="text-xs text-gray-400 leading-relaxed">
                {assessments.length} contr&ocirc;le{assessments.length > 1 ? 's' : ''} disponible{assessments.length > 1 ? 's' : ''} dans la liste &agrave; gauche.
                {draftCount > 0 && (
                  <> {draftCount} en brouillon &mdash; commencez ou reprenez votre travail.</>
                )}
              </p>
            </div>
          </div>
        )}

        <RightRail
          mission={mission}
          assessment={selectedAssessment ?? null}
          collapsed={!railOpen}
          onToggle={toggleRail}
        />

        {/* Floating shortcuts help button */}
        <button
          type="button"
          onClick={() => setShowShortcutsHelp(true)}
          className="fixed bottom-4 right-4 z-30 w-9 h-9 rounded-full bg-forest-700 text-white shadow-lg hover:bg-forest-900 flex items-center justify-center transition-colors"
          title="Raccourcis clavier (?)"
          aria-label="Raccourcis clavier"
        >
          <Keyboard size={15} />
        </button>
      </div>

      {showShortcutsHelp && <ShortcutsHelpModal onClose={() => setShowShortcutsHelp(false)} />}
    </div>
  )
}
