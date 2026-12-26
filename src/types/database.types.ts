// Types TypeScript generés a partir du schema Supabase
// Correspond aux migrations 00001 à 00021

// ============================================================
// Enums
// ============================================================

export type MissionStatus =
  | 'initialization'
  | 'scoping'
  | 'planning'
  | 'fieldwork'
  | 'internal_review'
  | 'client_review'
  | 'closure'

export type MissionRole =
  | 'associate'
  | 'lead_auditor'
  | 'auditor'

export type AssessmentStatus =
  | 'draft'
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'rejected'

export type ValidationStage =
  | 'auditor_submitted'
  | 'lead_review'
  | 'associate_review'
  | 'client_review'

export type ValidationDecision =
  | 'approved'
  | 'rejected'

export type QuestionType =
  | 'text'
  | 'textarea'
  | 'single_choice'
  | 'multiple_choice'
  | 'boolean'
  | 'file_upload'
  | 'date'
  | 'number'
  | 'scale_percent'
  | 'file'
  | 'organigramme'

export type ReportFormat = 'pdf' | 'pptx'

export type ReportStatus = 'generating' | 'ready' | 'error'

// ============================================================
// Tables plateforme
// ============================================================

export interface Organization {
  id: string
  name: string
  slug: string
  types: string[]
  // parent_org_id retiré (RFC 0007 P4b) : hiérarchie via le graphe organization_relationships.
  logo_url: string | null
  website: string | null
  phone: string | null
  address: string | null
  city: string | null
  country: string | null
  registration_number: string | null
  sector: string | null
  description: string | null
  is_active: boolean
  /** Nature de l'entité interne d'un groupe (cf. migration 00136). NULL sinon. */
  entity_type?: 'filiale' | 'site' | 'direction' | 'business_unit' | null
  /** Kill switch IA cabinet (cf. migration 00088). */
  ai_analysis_enabled?: boolean
  /** Moteur de mission par défaut de l'org (RFC 0003, migration 00181). */
  workflow_version?: 'audit' | 'controle'
  /** Remise globale de l'org (RFC 0006, migration 00199). */
  discount_pct?: number
  /** Produit d'accueil (RFC 0006, migration 00199). */
  home_product?: string | null
  /** Ancienneté maximale (mois) d'une mission reprise (L1, migration 00375). */
  reprise_max_age_months?: number
  created_at: string
  updated_at: string
}

export interface OrganizationInsert {
  id?: string
  name: string
  slug: string
  types?: string[]
  logo_url?: string | null
  website?: string | null
  phone?: string | null
  address?: string | null
  city?: string | null
  country?: string | null
  registration_number?: string | null
  sector?: string | null
  description?: string | null
  is_active?: boolean
  created_at?: string
  updated_at?: string
}

export interface OrganizationUpdate {
  name?: string
  slug?: string
  types?: string[]
  logo_url?: string | null
  website?: string | null
  phone?: string | null
  address?: string | null
  city?: string | null
  country?: string | null
  registration_number?: string | null
  sector?: string | null
  description?: string | null
  is_active?: boolean
  reprise_max_age_months?: number
}

export interface TenantConfig {
  id: string
  organization_id: string
  custom_domain: string | null
  logo_url: string | null
  primary_color: string
  secondary_color: string
  display_name: string | null
  favicon_url: string | null
  created_at: string
  updated_at: string
}

export interface TenantConfigInsert {
  id?: string
  organization_id: string
  custom_domain?: string | null
  logo_url?: string | null
  primary_color?: string
  secondary_color?: string
  display_name?: string | null
  favicon_url?: string | null
  created_at?: string
  updated_at?: string
}

export interface TenantConfigUpdate {
  custom_domain?: string | null
  logo_url?: string | null
  primary_color?: string
  secondary_color?: string
  display_name?: string | null
  favicon_url?: string | null
}

export type UserRole = 'auditor' | 'client'

export interface User {
  id: string
  auth_id: string
  organization_id: string
  email: string
  first_name: string
  last_name: string
  phone: string | null
  avatar_url: string | null
  job_title: string | null
  is_active: boolean
  last_sign_in_at: string | null
  role: UserRole
  client_org_id: string | null
  is_platform_owner: boolean
  password_changed_at: string | null
  created_at: string
  updated_at: string
}

export interface UserInsert {
  id?: string
  auth_id: string
  organization_id: string
  email: string
  first_name: string
  last_name: string
  phone?: string | null
  avatar_url?: string | null
  job_title?: string | null
  is_active?: boolean
  last_sign_in_at?: string | null
  role?: UserRole
  client_org_id?: string | null
  created_at?: string
  updated_at?: string
}

export interface UserUpdate {
  email?: string
  first_name?: string
  last_name?: string
  phone?: string | null
  avatar_url?: string | null
  job_title?: string | null
  is_active?: boolean
  last_sign_in_at?: string | null
  role?: UserRole
  client_org_id?: string | null
}

// ============================================================
// Tables portail client
// ============================================================

export type PortalStatus = 'pending' | 'invited' | 'active'
export type ClientPermission = 'contributor' | 'viewer' | 'approver'
export type ActionPriority = 'critical' | 'high' | 'medium' | 'low'
export type ActionStatus = 'open' | 'in_progress' | 'done'

export interface ClientPortalContact {
  id: string
  // RFC 0007 P2 (mig 00218-00220) : org auditée unifiée (remplace cabinet_client_id XOR entity_org_id).
  client_org_id: string
  user_id: string | null
  contact_name: string
  email: string
  phone: string | null
  job_title: string | null
  portal_status: PortalStatus
  invited_at: string | null
  created_at: string
  updated_at: string
}

export interface ClientMissionAccess {
  id: string
  contact_id: string
  mission_id: string
  permission: ClientPermission
  granted_by: string
  granted_at: string
}

export interface ClientActionItem {
  id: string
  mission_id: string
  control_id: string | null
  assessment_id: string | null
  title: string
  description: string | null
  priority: ActionPriority
  due_date: string | null
  status: ActionStatus
  assigned_contact_id: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export type DashboardView = 'executive' | 'pilotage' | 'operationnel'

export interface PlatformRolePermissions {
  can_create_mission: boolean
  can_assign_team: boolean
  can_be_lead: boolean
  can_designate_lead: boolean
  /** Permissions cabinet ajoutées par migration 00082 (optionnelles côté
   *  TypeScript pour les rôles legacy, traitées comme false si absentes). */
  can_delete_mission?: boolean
  can_manage_members?: boolean
  can_manage_clients?: boolean
  can_edit_organization?: boolean
  can_manage_roles?: boolean
  /** Édition du template de parcours du cabinet (RFC 0009, migration 00251). */
  can_manage_workflow?: boolean
  /** Accès à la piste d'audit (F6, migration 00179). */
  can_view_audit_trail?: boolean
  /** Risques et politiques (migration 00384). */
  can_manage_risks?: boolean
  can_manage_policies?: boolean
  can_approve_policies?: boolean
  /** Édition des critères de risque de l'org (RFC 0017 Lot 1, migration 00309). */
  can_manage_risk_criteria?: boolean
  /** Acceptation formelle d'un risque résiduel (RFC 0017 Lot 3, migration 00313). */
  can_accept_risk?: boolean
  /** Gérer les affectations de supervision (secteurs/assujettis aux membres, migration 00326). */
  can_manage_supervision_assignments?: boolean
  /** Gérer les templates de rapport du cabinet (RFC 0021 Lot 3, migration 00357). */
  can_manage_report_templates?: boolean
  /** Gérer le référentiel de secteurs de l'org (RFC 0022 Lot 1, migration 00368). */
  can_manage_sectors?: boolean
  /** Générer les rapports de supervision nationale (RFC 0024 Lot 1, migration 00370). */
  can_generate_national_report?: boolean
  dashboard_views?: DashboardView[]
  default_dashboard_view?: DashboardView
  /** Permissions groupe (optionnelles, ignorées pour les cabinets classiques) */
  can_view_supervision?: boolean
  can_create_campaign?: boolean
  can_manage_subsidiaries?: boolean
  can_view_entity_detail?: boolean
}

export interface ReportTemplateSection {
  key: string
  visible: boolean
  options?: Record<string, unknown>
  /** Section libre (A2) : contenu rédigé par le cabinet au lieu d'une section du catalogue. */
  kind?: 'custom'
  title?: string
  body?: string
}

/** Template de rapport (RFC 0021 Lot 3, migration 00357). */
/** Type de document couvert par un modèle (RFC 0021 E2, migration 00359). */
export type ReportDocumentType = 'audit_report' | 'scoping_note' | 'interview_cr'

export interface ReportTemplate {
  id: string
  organization_id: string
  name: string
  document_type: ReportDocumentType
  scope: 'cabinet' | 'client'
  client_id: string | null
  sections: ReportTemplateSection[]
  /** Surcharges de libellés fixes (clés plates : `<sectionKey>.title`, `.lead`,
   *  `cover.eyebrow`, `cover.confidentiality`, `letter.closing`). RFC 0021 B1. */
  texts: Record<string, string>
  is_default: boolean
  created_at: string
  updated_at: string
}

export interface ReportTemplateInsert {
  /** Injecté par le hook (RLS impose organization_id = get_my_organization_id()). */
  organization_id?: string
  name: string
  document_type?: ReportDocumentType
  scope?: 'cabinet' | 'client'
  client_id?: string | null
  sections?: ReportTemplateSection[]
  texts?: Record<string, string>
  is_default?: boolean
}

export interface PlatformRole {
  id: string
  organization_id: string
  name: string
  description: string | null
  permissions: PlatformRolePermissions
  is_default: boolean
  created_at: string
  updated_at: string
}

export interface PlatformRoleInsert {
  id?: string
  organization_id: string
  name: string
  description?: string | null
  permissions?: PlatformRolePermissions
  is_default?: boolean
  created_at?: string
  updated_at?: string
}

export interface PlatformRoleUpdate {
  name?: string
  description?: string | null
  permissions?: PlatformRolePermissions
  is_default?: boolean
}

export interface UserPlatformRole {
  id: string
  user_id: string
  platform_role_id: string
  assigned_by: string | null
  created_at: string
}

export interface UserPlatformRoleInsert {
  id?: string
  user_id: string
  platform_role_id: string
  assigned_by?: string | null
  created_at?: string
}

// ============================================================
// Tables referentiels
// ============================================================

export type FrameworkCategory = 'conformite' | 'gouvernance' | 'evaluation'

export interface Framework {
  id: string
  name: string
  slug: string
  description: string | null
  version: string | null
  publisher: string | null
  category: FrameworkCategory
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Domain {
  id: string
  framework_id: string
  code: string
  name: string
  description: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface AuditChecklistItem {
  label: string
  hint?: string
  evidence_type?: 'document' | 'interview' | 'observation' | 'test'
}

// Dimensions du score de confiance (6 axes + 2 facteurs). Cf migration 00159.
export type ScoreDimension =
  | 'security'
  | 'data_protection'
  | 'resilience'
  | 'integrity'
  | 'governance'
  | 'verifiability'
  | 'human_factor'
  | 'third_party'

export type DimensionSource = 'ai' | 'inherited' | 'manual'

export interface Control {
  id: string
  domain_id: string
  code: string
  name: string
  description: string | null
  guidance: string | null
  audit_checklist?: AuditChecklistItem[]
  // 1=very low, 5=critical. Default 3. From migration 00105.
  risk_level?: number
  // Dimension du score informée par ce contrôle (null = non classé). Migration 00159.
  dimension?: ScoreDimension | null
  dimension_source?: DimensionSource | null
  dimension_confidence?: number | null
  sort_order: number
  created_at: string
  updated_at: string
}

export type ControlMappingRelationship = 'equivalent' | 'partial' | 'related'

export interface ControlMapping {
  id: string
  source_control_id: string
  target_control_id: string
  relationship: ControlMappingRelationship
  notes: string | null
  created_at: string
}

export type EvidenceRequestStatus =
  | 'pending'
  | 'uploaded'
  | 'declined_by_client'
  | 'accepted'
  | 'reissued'
  | 'escalated_to_finding'

export type EvidenceDeclineReason = 'inexistant' | 'non_applicable' | 'confidentialite'

export interface EvidenceItem {
  id: string
  framework_id: string | null
  name: string
  description: string | null
  kind: EvidenceKind
  created_at: string
  updated_at: string
}

export interface EvidenceCatalogItem {
  id: string
  control_id: string
  /** Preuve canonique mutualisée (migration 00275) ; partagée entre contrôles si identique. */
  evidence_item_id: string | null
  name: string
  description: string | null
  is_required: boolean
  kind: EvidenceKind
  sort_order: number
  created_at: string
  updated_at: string
}

export interface MissionEvidenceRequest {
  id: string
  mission_id: string
  evidence_catalog_id: string
  requested_by: string
  status: EvidenceRequestStatus
  created_at: string
  decline_reason?: EvidenceDeclineReason | null
  decline_justification?: string | null
  declined_by?: string | null
  declined_at?: string | null
  auditor_response?: string | null
  auditor_decided_by?: string | null
  auditor_decided_at?: string | null
  escalated_assessment_id?: string | null
}

export interface QuestionnaireTemplate {
  id: string
  framework_id: string
  name: string
  description: string | null
  version: string | null
  is_active: boolean
  /** Formule : 'context' (prise de connaissance) | 'self_assessment' (auto-évaluation) - RFC 0015. */
  kind: 'context' | 'self_assessment'
  created_at: string
  updated_at: string
}

export type ShowIfOperator = 'equals' | 'not_equals' | 'truthy' | 'falsy'

export interface ShowIfCondition {
  question_code: string
  operator: ShowIfOperator
  value?: unknown
}

export interface Question {
  id: string
  template_id: string
  code: string
  text: string
  description: string | null
  question_type: QuestionType
  options: string[] | null
  is_required: boolean
  sort_order: number
  prefill_source?: string | null
  show_if?: ShowIfCondition | null
  /** Réponse qui indique la conformité (pré-suggestion de verdict). Null = pas de polarité. */
  expected_answer?: string | null
  /** Réponse qui place les contrôles liés hors périmètre (cadrage → périmètre). */
  scope_exclude_value?: string | null
  created_at: string
  updated_at: string
}

// ============================================================
// Tables mission
// ============================================================

export type MissionKind = 'audit' | 'continuous_supervision'

/** Reprise d'une mission précédente (L1) : cotations à confirmer + preuves, ou preuves seules. */
export type MissionRepriseMode = 'full' | 'evidence'

export interface Mission {
  id: string
  cabinet_id: string
  client_id: string
  framework_id: string
  name: string
  description: string | null
  status: MissionStatus
  audit_conclusion?: string | null
  audit_conclusion_comment?: string | null
  kind: MissionKind
  /** Moteur figé à la création (RFC 0003, migration 00181). */
  workflow_version?: 'audit' | 'controle'
  /** Snapshot des étapes/sous-étapes désélectionnées, figé à la création (RFC 0009, migration 00251). */
  workflow_disabled_steps?: string[]
  /** Template de parcours choisi à la création (RFC 0009 phase 2, migration 00253). */
  workflow_template_id?: string | null
  /** Mission précédente dont celle-ci est la revue périodique (n°18 Lot 3, migration 00364). */
  review_of_mission_id?: string | null
  /** Mode de reprise de la mission review_of_mission_id (L1, migration 00375). */
  reprise_mode?: MissionRepriseMode | null
  /** Date de clôture, posée par trigger uniquement (migration 00375). */
  closed_at?: string | null
  /** Surcharge du consentement IA pour cette mission (NULL = hérite du client ; RFC 0012, migration 00262). */
  ai_consent_override?: boolean | null
  /** Surcharge de l'anonymisation IA pour cette mission (NULL = hérite du client ; RFC 0012 P4, migration 00266). */
  ai_anonymize_override?: boolean | null
  lead_auditor_id: string | null
  associate_id: string | null
  start_date: string | null
  end_date: string | null
  is_active: boolean
  audit_objectives: string | null
  audit_criteria: string | null
  scoping_notes: string | null
  campaign_id: string | null
  /** Bac à sable de démonstration (E4, migration 00235) - exclu des indicateurs. */
  is_demo: boolean
  demo_owner_id: string | null
  created_at: string
  updated_at: string
}

export interface MissionInsert {
  id?: string
  cabinet_id: string
  client_id: string
  framework_id: string
  name: string
  description?: string | null
  status?: MissionStatus
  kind?: MissionKind
  ai_consent_override?: boolean | null
  ai_anonymize_override?: boolean | null
  lead_auditor_id?: string | null
  associate_id?: string | null
  start_date?: string | null
  end_date?: string | null
  is_active?: boolean
  campaign_id?: string | null
  is_demo?: boolean
  demo_owner_id?: string | null
  created_at?: string
  updated_at?: string
}

export interface MissionUpdate {
  name?: string
  description?: string | null
  status?: MissionStatus
  ai_consent_override?: boolean | null
  ai_anonymize_override?: boolean | null
  lead_auditor_id?: string | null
  associate_id?: string | null
  start_date?: string | null
  end_date?: string | null
  is_active?: boolean
}

export interface MissionMember {
  id: string
  mission_id: string
  user_id: string
  role: MissionRole
  created_at: string
}

export interface MissionMemberInsert {
  id?: string
  mission_id: string
  user_id: string
  role: MissionRole
  created_at?: string
}

export interface MissionControlAssignment {
  id: string
  mission_id: string
  control_id: string
  auditor_id: string
  created_at: string
}

export interface MissionControlAssignmentInsert {
  id?: string
  mission_id: string
  control_id: string
  auditor_id: string
  created_at?: string
}

export interface ControlAssessment {
  id: string
  mission_id: string
  control_id: string
  auditor_id: string
  status: AssessmentStatus
  evidence_notes: string | null
  observations: string | null
  conformity_level: string | null
  conformity_override_reason: string | null
  cycle_id: string | null
  /** Revue périodique (n°18 Lot 3b) : 'unchanged' / 'modified' vs la revue précédente. */
  review_delta?: 'unchanged' | 'modified' | null
  created_at: string
  updated_at: string
}

export interface ControlAssessmentInsert {
  id?: string
  mission_id: string
  control_id: string
  auditor_id: string
  status?: AssessmentStatus
  evidence_notes?: string | null
  cycle_id?: string | null
  created_at?: string
  updated_at?: string
}

export type FindingClassification = 'major_nc' | 'minor_nc' | 'observation' | 'strength'
export type CARStatus = 'open' | 'client_responded' | 'verified' | 'closed'
export type CARVerification = 'pending' | 'accepted' | 'rejected'
export type AuditConclusion = 'conformant' | 'partially_conformant' | 'non_conformant'

export interface ControlAssessmentUpdate {
  status?: AssessmentStatus
  evidence_notes?: string | null
  observations?: string | null
  conformity_level?: string | null
  conformity_override_reason?: string | null
}

export interface CorrectiveActionRequest {
  id: string
  /** Null pour les actions saisies manuellement par le regulateur (source='manual', migration 00353). */
  mission_id: string | null
  assessment_id: string | null
  /** FK vers assessment_findings.id depuis migration 00100 (source de verite). */
  finding_id: string | null
  /** Origine : 'mission' (derive d'un constat) ou 'manual' (saisie regulateur). Migration 00353. */
  source: 'mission' | 'manual'
  /** Assujetti cible pour les actions manuelles (null pour les CAR de mission, derive via mission.client_id). Migration 00353. */
  entity_id: string | null
  code: string
  /** Snapshot denormalise au moment de la creation. Source de verite : finding_id. */
  finding_classification: string
  control_code: string | null
  control_name: string | null
  description: string
  normative_reference: string | null
  deadline: string | null
  client_root_cause: string | null
  client_action: string | null
  client_responsible_id: string | null
  client_target_date: string | null
  client_proof_path: string | null
  verification_status: CARVerification
  verification_comment: string | null
  verified_by: string | null
  verified_at: string | null
  status: CARStatus
  cycle_id: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export type SupervisionCycleStatus = 'planned' | 'in_progress' | 'closed'

export interface SupervisionCycle {
  id: string
  mission_id: string
  period_label: string
  period_start: string
  period_end: string
  status: SupervisionCycleStatus
  score: number | null
  conformity_summary: Record<string, unknown> | null
  lead_auditor_id: string | null
  created_by: string
  closed_by: string | null
  closed_at: string | null
  created_at: string
  updated_at: string
}

export interface SupervisionCycleInsert {
  id?: string
  mission_id: string
  period_label: string
  period_start: string
  period_end: string
  status?: SupervisionCycleStatus
  score?: number | null
  conformity_summary?: Record<string, unknown> | null
  lead_auditor_id?: string | null
  created_by: string
}

export interface AssessmentValidation {
  id: string
  assessment_id: string
  stage: ValidationStage
  decision: ValidationDecision
  comment: string | null
  validated_by: string
  created_at: string
}

export interface AssessmentValidationInsert {
  id?: string
  assessment_id: string
  stage: ValidationStage
  decision: ValidationDecision
  comment?: string | null
  validated_by: string
  created_at?: string
}

export type MissionStatusEventType =
  | 'sent_to_client'
  | 'returned_to_fieldwork'
  | 'client_validated'
  | 'client_rejected'

export interface MissionStatusEvent {
  id: string
  mission_id: string
  organization_id: string
  event_type: MissionStatusEventType
  actor_user_id: string | null
  actor_label: string | null
  reason: string | null
  from_status: string | null
  to_status: string | null
  metadata: Record<string, unknown>
  created_at: string
}

export interface MissionStatusEventInsert {
  id?: string
  mission_id: string
  organization_id: string
  event_type: MissionStatusEventType
  actor_user_id?: string | null
  actor_label?: string | null
  reason?: string | null
  from_status?: string | null
  to_status?: string | null
  metadata?: Record<string, unknown>
  created_at?: string
}

export type QuestionnaireSkipReason = 'rssi_validation' | 'no_object' | 'unknown'

export interface QuestionnaireInstance {
  id: string
  mission_id: string
  template_id: string
  snapshot: Record<string, unknown>
  due_date: string | null
  created_at: string
}

export interface QuestionnaireInstanceInsert {
  id?: string
  mission_id: string
  template_id: string
  snapshot: Record<string, unknown>
  due_date?: string | null
  created_at?: string
}

export interface QuestionnaireResponse {
  id: string
  instance_id: string
  question_code: string
  response: Record<string, unknown> | null
  responded_by: string
  skip_reason: QuestionnaireSkipReason | null
  is_prefilled: boolean
  entered_by_auditor: boolean
  created_at: string
  updated_at: string
}

export interface QuestionnaireResponseCommentRow {
  id: string
  instance_id: string
  question_code: string
  // null when the original author has been deleted (preserves audit trail)
  author_id: string | null
  parent_id: string | null
  text: string
  mentioned_user_ids: string[]
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface QuestionnaireResponseCommentInsert {
  id?: string
  instance_id: string
  question_code: string
  author_id: string
  parent_id?: string | null
  text: string
  mentioned_user_ids?: string[]
}

export interface QuestionnaireResponseCommentUpdate {
  text?: string
  mentioned_user_ids?: string[]
  deleted_at?: string | null
}

export interface QuestionnaireResponseInsert {
  id?: string
  instance_id: string
  question_code: string
  response?: Record<string, unknown> | null
  responded_by: string
  skip_reason?: QuestionnaireSkipReason | null
  is_prefilled?: boolean
  created_at?: string
  updated_at?: string
}

export interface QuestionnaireResponseUpdate {
  response?: Record<string, unknown> | null
  skip_reason?: QuestionnaireSkipReason | null
}

export interface PartieInteressee {
  nom: string
  type: 'interne' | 'externe'
  attentes: string
}

export interface ExigenceReglementaire {
  nom: string
  type: 'legale' | 'reglementaire' | 'contractuelle' | 'normative'
  description: string
  impact: 'fort' | 'moyen' | 'faible'
}

export interface CabinetClient {
  id: string
  cabinet_id: string
  client_org_id: string | null
  client_name: string
  client_email_domain: string | null
  client_registration_number: string | null
  client_sector: string | null
  client_address: string | null
  client_city: string | null
  client_country: string | null
  client_website: string | null
  client_phone: string | null
  effectifs: string | null
  chiffre_affaires: string | null
  nombre_sites: number | null
  activites_principales: string | null
  structure_hierarchique: string | null
  parties_interessees: PartieInteressee[]
  exigences_reglementaires: ExigenceReglementaire[]
  logo_url: string | null
  brand_primary_color: string | null
  brand_secondary_color: string | null
  brand_accent_color: string | null
  brand_font: string | null
  it_environment: string | null
  it_systems: string[]
  notes: string | null
  /** Consentement IA du client (RFC 0012, migration 00262). NULL/false = non consenti. */
  ai_consent: boolean | null
  ai_consent_at: string | null
  ai_consent_by: string | null
  /** Anonymisation réversible avant envoi IA (RFC 0012 P4, migration 00266). NULL/false = désactivé. */
  ai_anonymize: boolean | null
  ai_anonymize_at: string | null
  ai_anonymize_by: string | null
  /** Fiche client de démonstration (E4, migration 00235). */
  is_demo: boolean
  demo_owner_id: string | null
  created_at: string
  updated_at: string
}

export interface CabinetClientInsert {
  id?: string
  cabinet_id: string
  client_org_id?: string | null
  client_name: string
  client_email_domain?: string | null
  client_registration_number?: string | null
  client_sector?: string | null
  client_address?: string | null
  client_city?: string | null
  client_country?: string | null
  client_website?: string | null
  client_phone?: string | null
  effectifs?: string | null
  chiffre_affaires?: string | null
  nombre_sites?: number | null
  activites_principales?: string | null
  structure_hierarchique?: string | null
  parties_interessees?: PartieInteressee[]
  exigences_reglementaires?: ExigenceReglementaire[]
  notes?: string | null
  ai_consent?: boolean | null
  ai_consent_at?: string | null
  ai_consent_by?: string | null
  ai_anonymize?: boolean | null
  ai_anonymize_at?: string | null
  ai_anonymize_by?: string | null
  is_demo?: boolean
  demo_owner_id?: string | null
}

export interface CabinetClientUpdate {
  client_name?: string
  client_email_domain?: string | null
  client_registration_number?: string | null
  client_sector?: string | null
  client_address?: string | null
  client_city?: string | null
  client_country?: string | null
  client_website?: string | null
  client_phone?: string | null
  effectifs?: string | null
  chiffre_affaires?: string | null
  nombre_sites?: number | null
  activites_principales?: string | null
  structure_hierarchique?: string | null
  parties_interessees?: PartieInteressee[]
  exigences_reglementaires?: ExigenceReglementaire[]
  logo_url?: string | null
  brand_primary_color?: string | null
  brand_secondary_color?: string | null
  brand_accent_color?: string | null
  brand_font?: string | null
  notes?: string | null
  ai_consent?: boolean | null
  ai_consent_at?: string | null
  ai_consent_by?: string | null
  ai_anonymize?: boolean | null
  ai_anonymize_at?: string | null
  ai_anonymize_by?: string | null
}

export interface SignatureEvidence {
  page: number | null
  quote: string
}

export interface DocumentSignature {
  role: string | null
  name: string | null
  signed: boolean
  date: string | null
  /** Required when signed=true (Pass 1 schema 2026+). Optional for older extractions. */
  evidence?: SignatureEvidence | null
}

export interface VersionEvidence {
  location: string
  quote: string
}

export interface DocumentAiMetadata {
  version: string | null
  /** Optional (Pass 1 schema 2026+). Where + citation supporting `version`. */
  version_evidence?: VersionEvidence | null
  last_revision_date: string | null
  signatures: DocumentSignature[]
  formality_score: number | null
  scope_declared: string | null
  key_topics: string[]
  page_count: number | null
  /** Optional: human-readable summary of what the doc covers (1-2 sentences). */
  synthesis: string | null
}

export interface Document {
  id: string
  mission_id: string
  assessment_id: string | null
  control_id: string | null
  evidence_request_id: string | null
  /** Preuve canonique à laquelle ce document répond (migration 00275). */
  evidence_item_id: string | null
  /** Preuve reprise d'une mission précédente : document d'origine (L1, migration 00375). */
  carried_from_document_id?: string | null
  /** Fin de validité de la preuve, NULL = sans échéance (L3, migration 00377). */
  valid_until?: string | null
  uploaded_by: string
  file_name: string
  file_path: string
  file_size: number | null
  mime_type: string | null
  description: string | null
  anthropic_file_id: string | null
  anthropic_file_uploaded_at: string | null
  anthropic_file_kind: 'document' | 'image' | null
  ai_metadata: DocumentAiMetadata | null
  ai_extracted_at: string | null
  ai_extract_error: string | null
  ai_sensitivity: 'faible' | 'moyenne' | 'elevee' | 'non_inspecte' | null
  ai_pii_count: number | null
  ai_financial_count: number | null
  ai_secret_count: number | null
  /** Détail par catégorie (comptes only, aucune valeur) - RFC 0012 P2, migration 00265. */
  ai_detected_categories: Record<string, number> | null
  ai_exposure_at: string | null
  created_at: string
}

export interface DocumentInsert {
  id?: string
  mission_id: string
  assessment_id?: string | null
  control_id?: string | null
  evidence_request_id?: string | null
  evidence_item_id?: string | null
  uploaded_by: string
  file_name: string
  file_path: string
  file_size?: number | null
  mime_type?: string | null
  description?: string | null
  created_at?: string
}

export interface Comment {
  id: string
  mission_id: string
  assessment_id: string | null
  author_id: string
  content: string
  created_at: string
  updated_at: string
}

export interface CommentInsert {
  id?: string
  mission_id: string
  assessment_id?: string | null
  author_id: string
  content: string
  created_at?: string
  updated_at?: string
}

export interface CommentUpdate {
  content?: string
}

export type RegulatoryType = 'legale' | 'reglementaire' | 'sectorielle' | 'normative'
export type RegulatoryJurisdiction = 'Sénégal' | 'UEMOA' | 'CEDEAO' | 'CIMA' | 'International'

export interface RegulatoryObligation {
  obligation: string
  article: string
}

export interface RegulatoryControlMapping {
  framework: string
  controls: string[]
}

export interface RegulatoryCatalogItem {
  id: string
  name: string
  short_name: string
  type: RegulatoryType
  jurisdiction: RegulatoryJurisdiction
  applicable_sectors: string[]
  description: string
  key_obligations: RegulatoryObligation[]
  penalties: string | null
  authority: string | null
  reference_url: string | null
  related_controls: RegulatoryControlMapping[]
  impact: string
  is_active: boolean
  created_at: string
  updated_at: string
}

export type NotificationType = 'submission' | 'approval' | 'rejection' | 'client_response' | 'mission_closure' | 'invitation' | 'support' | 'client_review' | 'mission_assigned' | 'car' | 'admin_view' | 'review_due'

/** Cycle de revue périodique (assujetti × référentiel) — n°18 Lot 1, migration 00362. */
export interface AssujettiReviewCycle {
  id: string
  organization_id: string
  framework_id: string
  frequency_months: number | null
  last_reviewed_at: string | null
  next_review_at: string | null
  last_mission_id: string | null
  created_at: string
  updated_at: string
}

/** Préférences in-app de notifications (RFC n°17 Lot 4, migration 00361). */
export interface NotificationPreferences {
  user_id: string
  muted_types: NotificationType[]
  updated_at: string
}

export interface Notification {
  id: string
  user_id: string
  type: NotificationType
  title: string
  body: string | null
  link: string | null
  is_read: boolean
  metadata: Record<string, unknown>
  created_at: string
}

export interface Report {
  id: string
  mission_id: string
  format: ReportFormat
  status: ReportStatus
  version: number
  file_path: string | null
  generated_by: string | null
  error_message: string | null
  created_at: string
}

export interface ReportInsert {
  id?: string
  mission_id: string
  format: ReportFormat
  status?: ReportStatus
  version?: number
  file_path?: string | null
  generated_by?: string | null
  error_message?: string | null
  created_at?: string
}

// ============================================================
// Scoping (migrations 00036-00039)
// ============================================================

export interface MissionExclusion {
  id: string
  mission_id: string
  control_id: string
  reason: string
  created_at: string
}

export interface MissionExclusionInsert {
  id?: string
  mission_id: string
  control_id: string
  reason: string
}

export interface MissionRisk {
  id: string
  mission_id: string
  title: string
  risk_level: RiskLevel
  description: string | null
  domain_ids: string[]
  source: string | null
  created_by: string
  created_at: string
  updated_at: string
  /** Horodatage de promotion vers le registre Gëstu Risk de l'org auditée (null = non promu). */
  promoted_at: string | null
}

export interface MissionRiskInsert {
  id?: string
  mission_id: string
  title: string
  risk_level?: RiskLevel
  description?: string | null
  domain_ids?: string[]
  source?: string | null
  created_by: string
}

export interface MissionRiskUpdate {
  title?: string
  risk_level?: RiskLevel
  description?: string | null
  domain_ids?: string[]
  source?: string | null
}

export interface AuditHistoryEntry {
  id: string
  cabinet_client_id: string
  year: number
  framework_name: string
  score: number | null
  findings_count: number | null
  notes: string | null
  created_at: string
}

export interface AuditHistoryInsert {
  id?: string
  cabinet_client_id: string
  year: number
  framework_name: string
  score?: number | null
  findings_count?: number | null
  notes?: string | null
}

// ============================================================
// Planning (migrations 00033-00035)
// ============================================================

export type RiskLevel = 'critical' | 'high' | 'medium' | 'low'
export type AuditTechnique = 'inspection' | 'entretien' | 'observation' | 'reexecution' | 'echantillon' | 'analytique'
export type InterviewStatus = 'scheduled' | 'completed' | 'cancelled' | 'rescheduled'

export interface ControlPlanning {
  id: string
  mission_id: string
  control_id: string
  risk_level: RiskLevel
  audit_techniques: AuditTechnique[]
  sampling_population: number | null
  sampling_size: number | null
  estimated_hours: number
  notes: string | null
  created_at: string
  updated_at: string
}

export interface ControlPlanningInsert {
  id?: string
  mission_id: string
  control_id: string
  risk_level?: RiskLevel
  audit_techniques?: AuditTechnique[]
  sampling_population?: number | null
  sampling_size?: number | null
  estimated_hours?: number
  notes?: string | null
}

export interface ControlPlanningUpdate {
  risk_level?: RiskLevel
  audit_techniques?: AuditTechnique[]
  sampling_population?: number | null
  sampling_size?: number | null
  estimated_hours?: number
  notes?: string | null
}

export interface ClientContact {
  id: string
  mission_id: string
  name: string
  job_title: string | null
  department: string | null
  email: string | null
  phone: string | null
  is_primary: boolean
  created_at: string
}

export interface ClientContactInsert {
  id?: string
  mission_id: string
  name: string
  job_title?: string | null
  department?: string | null
  email?: string | null
  phone?: string | null
  is_primary?: boolean
}

export interface ClientContactUpdate {
  name?: string
  job_title?: string | null
  department?: string | null
  email?: string | null
  phone?: string | null
  is_primary?: boolean
}

// Phase D : PV pre-rempli structure par sujet (snapshot a la creation).
export interface PvTemplateSection {
  topic_id: string
  topic_name: string
  control_codes: string[]
  questions: string[]
}

export interface PvTemplate {
  sections: PvTemplateSection[]
}

// Saisie progressive de l'auditeur. Les indices de question_responses
// correspondent aux indices de pv_template.sections[i].questions.
export interface PvNotesSection {
  topic_id: string
  summary: string
  question_responses: Record<string, string>
}

export interface PvNotes {
  sections: PvNotesSection[]
}

export interface InterviewSchedule {
  id: string
  mission_id: string
  auditor_id: string
  title: string
  scheduled_date: string
  scheduled_time: string
  duration_minutes: number
  location: string | null
  notes: string | null
  status: InterviewStatus
  pv_template: PvTemplate | null
  pv_notes: PvNotes | null
  created_at: string
  updated_at: string
}

export interface InterviewScheduleInsert {
  id?: string
  mission_id: string
  auditor_id: string
  title: string
  scheduled_date: string
  scheduled_time: string
  duration_minutes?: number
  location?: string | null
  notes?: string | null
  status?: InterviewStatus
  pv_template?: PvTemplate | null
  pv_notes?: PvNotes | null
}

export interface InterviewScheduleUpdate {
  auditor_id?: string
  title?: string
  scheduled_date?: string
  scheduled_time?: string
  duration_minutes?: number
  location?: string | null
  notes?: string | null
  status?: InterviewStatus
  pv_notes?: PvNotes | null
}

// ============================================================
// Interview matrix : N:N entretien <-> sujet, entretien <-> acteur
// (migration 00113 - phase C refonte Entretiens)
// ============================================================

export interface InterviewTopicLink {
  interview_id: string
  topic_id: string
}

export interface InterviewActorLink {
  interview_id: string
  actor_id: string
}

// ============================================================
// Question <-> Control link (migration 00098)
// ============================================================

export interface QuestionControlLink {
  question_id: string
  control_id: string
  weight: number
}

export interface QuestionControlLinkInsert {
  question_id: string
  control_id: string
  weight?: number
}

// ============================================================
// Assessment Findings (migration 00099, hardened by 00104)
// ============================================================
// FindingClassification is already declared above (line ~564).

export type FindingPriority = 'critical' | 'high' | 'medium' | 'low'

export interface AssessmentFinding {
  id: string
  assessment_id: string
  ord: number
  classification: FindingClassification
  description: string
  risk: string | null
  recommendation: string | null
  priority: FindingPriority | null
  proposed_deadline: string | null
  ai_generated: boolean
  created_at: string
  updated_at: string
  /** Horodatage de promotion vers le registre Gëstu Risk de l'org auditée (null = non promu). */
  promoted_at: string | null
  /** Groupe partagé des répliques d'un constat systémique (null = constat local). Lot 2. */
  systemic_group_id: string | null
  /** true sur la réplique d'origine du groupe systémique (porte l'action corrective partagée). */
  is_systemic_origin: boolean
  /** Preuve canonique rattachée au constat (migration 00275) ; support de propagation. */
  evidence_item_id: string | null
}

export interface AssessmentFindingInsert {
  id?: string
  assessment_id: string
  ord?: number
  classification: FindingClassification
  description: string
  risk?: string | null
  recommendation?: string | null
  priority?: FindingPriority | null
  proposed_deadline?: string | null
  ai_generated?: boolean
  systemic_group_id?: string | null
  is_systemic_origin?: boolean
  evidence_item_id?: string | null
}

export interface AssessmentFindingUpdate {
  ord?: number
  classification?: FindingClassification
  description?: string
  risk?: string | null
  recommendation?: string | null
  priority?: FindingPriority | null
  proposed_deadline?: string | null
  systemic_group_id?: string | null
  is_systemic_origin?: boolean
  evidence_item_id?: string | null
}

// Bibliothèque de constats-types réutilisables (Lot 3, catalogue lié / mémoire du cabinet).
export type FindingTemplateScope = 'platform' | 'cabinet'

export interface FindingTemplate {
  id: string
  scope: FindingTemplateScope
  org_id: string | null
  control_id: string
  classification: FindingClassification
  description: string
  risks: string[]
  recommendations: string[]
  usage_count: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface FindingTemplateInsert {
  id?: string
  scope: FindingTemplateScope
  org_id?: string | null
  control_id: string
  classification: FindingClassification
  description: string
  risks?: string[]
  recommendations?: string[]
  usage_count?: number
  created_by?: string | null
}

export interface FindingTemplateUpdate {
  description?: string
  risks?: string[]
  recommendations?: string[]
  usage_count?: number
}

// ============================================================
// Control Comments / Discussion (migration 00103, hardened by 00104)
// ============================================================

export interface ControlCommentRow {
  id: string
  mission_id: string
  control_id: string
  // null when the original author has been deleted (preserves audit trail)
  author_id: string | null
  parent_id: string | null
  text: string
  mentioned_user_ids: string[]
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface ControlCommentInsert {
  id?: string
  mission_id: string
  control_id: string
  author_id: string
  parent_id?: string | null
  text: string
  mentioned_user_ids?: string[]
}

export interface ControlCommentUpdate {
  text?: string
  mentioned_user_ids?: string[]
  deleted_at?: string | null
}

// ============================================================
// Audit topics - meta-themes regroupant N controles d'un referentiel
// (ex: "Gestion des acces" couvre A.5.15-18, A.8.2, A.8.3, A.8.5).
// framework_id non null = template plateforme, mission_id non null = custom mission.
// ============================================================

export interface AuditTopic {
  id: string
  framework_id: string | null
  mission_id: string | null
  name: string
  description: string | null
  is_active: boolean
  sort_order: number
  default_questions: string[]
  created_at: string
  updated_at: string
}

export interface AuditTopicInsert {
  id?: string
  framework_id?: string | null
  mission_id?: string | null
  name: string
  description?: string | null
  is_active?: boolean
  sort_order?: number
}

export interface AuditTopicUpdate {
  name?: string
  description?: string | null
  is_active?: boolean
  sort_order?: number
}

export interface TopicControlLink {
  topic_id: string
  control_id: string
}

export interface TopicControlLinkInsert {
  topic_id: string
  control_id: string
}

// ============================================================
// Database type (pour Supabase client type)
// ============================================================

// ============================================================
// Centre d'aide / Support (Phase 0-1)
// ============================================================

export type SupportNature = 'bug' | 'demande' | 'suggestion'
export type SupportStatus = 'open' | 'in_progress' | 'answered' | 'escalated' | 'resolved' | 'closed'
export type SupportDemandeSubtype = 'password_reset' | 'feature_activation' | 'plan_change' | 'access_member'

export interface SupportRequest {
  id: string
  nature: SupportNature
  subtype: string | null
  status: SupportStatus
  title: string
  body: string | null
  requester_user_id: string
  cabinet_id: string
  mission_id: string | null
  role_at_submit: string | null
  context: Record<string, unknown>
  created_at: string
  updated_at: string
}

export interface SupportRequestInsert {
  nature: SupportNature
  subtype?: string | null
  status?: SupportStatus
  title: string
  body?: string | null
  requester_user_id: string
  cabinet_id: string
  mission_id?: string | null
  role_at_submit?: string | null
  context?: Record<string, unknown>
}

export interface SupportRequestUpdate {
  status?: SupportStatus
  body?: string | null
  context?: Record<string, unknown>
}

export interface SupportMessage {
  id: string
  request_id: string
  author_user_id: string
  author_name: string | null
  body: string
  created_at: string
}

export interface SupportMessageInsert {
  request_id: string
  author_user_id: string
  body: string
}

export type HelpAudience = 'all' | 'staff' | 'client'

export interface HelpArticle {
  id: string
  slug: string
  category: string
  title: string
  excerpt: string
  body: string
  keywords: string[]
  audience: HelpAudience
  is_published: boolean
  sort_order: number
  video_url: string | null
  created_at: string
  updated_at: string
}

export interface HelpArticleInsert {
  slug: string
  category: string
  title: string
  excerpt?: string
  body?: string
  keywords?: string[]
  audience?: HelpAudience
  is_published?: boolean
  sort_order?: number
  video_url?: string | null
}

export interface HelpArticleUpdate {
  slug?: string
  category?: string
  title?: string
  excerpt?: string
  body?: string
  keywords?: string[]
  audience?: HelpAudience
  is_published?: boolean
  sort_order?: number
  video_url?: string | null
}

/**
 * Helper qui rend nos interfaces compatibles avec GenericTable de supabase-js v2.
 * supabase-js requiert Row/Insert/Update extends Record<string, unknown> ; les
 * `interface` TypeScript ne satisfont pas ce contrat structurellement (vs un type
 * alias inline), ce qui faisait tomber l'inference de tous les .select() en `never`.
 * L'intersection force la conformite sans modifier la forme reelle.
 */
// ============================================================
// Graphe relationnel des organisations (RFC 0001, migration 00156)
// ============================================================

export type RelationshipNature =
  | 'self'
  | 'audit_engagement'
  | 'group_ownership'
  | 'regulatory_supervision'
  | 'delegation'
export type RelationshipStatus = 'active' | 'ended' | 'suspended'

export interface OrganizationRelationship {
  id: string
  actor_org_id: string
  target_org_id: string
  nature: RelationshipNature
  status: RelationshipStatus
  visibility_overrides: Record<string, unknown> | null
  scope: Record<string, unknown> | null
  started_at: string
  ended_at: string | null
  created_by: string | null
  created_at: string
}

type Rec = Record<string, unknown>

// Capacités / éditions (RFC 0001, migration 00160)
export type Capability =
  | 'comply' | 'risk' | 'policy' | 'privacy'
  | 'awareness' | 'incidents' | 'measures' | 'supervision'
  | 'client_portal' | 'continuous_compliance' | 'vendor'
export type CapabilityStatus = 'active' | 'trial' | 'disabled'

// -- RFC 0014 - Conformité continue (connecteurs de preuve) --------------------
export type ConnectorProvider = 'entra' | 'google' | 'github' | 'aws' | 'azure' | 'gcp' | 'tenable'
export type EvidenceVerdict = 'pass' | 'fail' | 'warn' | 'na'
export type CheckSeverity = 'faible' | 'moyen' | 'fort' | 'critique'

export interface ControlCheck {
  id: string
  provider: ConnectorProvider
  check_key: string
  title: string
  description: string | null
  default_params: Record<string, unknown>
  dimension: ScoreDimension | null
  severity_on_fail: CheckSeverity
  created_at: string
}

export interface ConnectorIntegration {
  id: string
  organization_id: string
  provider: ConnectorProvider
  status: 'active' | 'revoked' | 'error'
  scopes: string[]
  secret_ref: string | null
  external_account: string | null
  connected_by: string | null
  connected_at: string
  last_sync_at: string | null
  last_error: string | null
}

export interface EvidenceResult {
  id: string
  organization_id: string
  check_id: string
  control_id: string | null
  mission_id: string | null
  verdict: EvidenceVerdict
  value: Record<string, unknown>
  raw_ref: string | null
  collected_at: string
  expires_at: string | null
  hash: string | null
}

// Catalogue produits (RFC 0006, migration 00198). Lecture seule côté front
// (écritures service_role) → Insert/Update = never dans Database.Tables.
export interface Product {
  key: string
  name: string
  title: string
  description: string
  accent_color: string
  badge: string
  is_home_eligible: boolean
  is_published: boolean
  active_default: boolean
  monthly_price: number
  sort_order: number
}

export interface ProductFeature {
  id: string
  product_key: string
  key: string
  label: string
  is_core: boolean
  monthly_price: number
  capability: Capability | null
  sort_order: number
}

export interface ProductCapability {
  product_key: string
  capability: Capability
}

// Abonnements (RFC 0006, migrations 00199-00200). Lecture own-org ; écritures service_role.
export type SubscriptionStatus = 'active' | 'trial' | 'suspended'

export interface OrgSubscription {
  id: string
  organization_id: string
  product_key: string
  status: SubscriptionStatus
  trial_ends_at: string | null
  unit_price: number
  discount_pct: number
  plan_slug: string | null
  started_at: string
  suspended_at: string | null
  created_by: string | null
  updated_at: string
}

export interface OrgSubscriptionFeature {
  id: string
  subscription_id: string
  feature_key: string
  unit_price: number
}

export interface PlanQuota {
  plan_slug: string
  quota_key: string
  limit_value: number | null
}

export interface PlatformPasswordPolicy {
  id: number
  min_length: number
  require_upper: boolean
  require_lower: boolean
  require_digit: boolean
  require_symbol: boolean
  min_unique: number
  forbid_common: boolean
  check_hibp: boolean
  rotation_days: number | null
  history_count: number
  updated_at: string
  updated_by: string | null
}
export type PlatformPasswordPolicyUpdate = Partial<Omit<PlatformPasswordPolicy, 'id'>>

// Astuces d'onboarding fermées par un utilisateur (E5, migration 00234).
export interface UserDismissedTip {
  user_id: string
  tip_key: string
  dismissed_at: string
}
export type UserDismissedTipInsert = Pick<UserDismissedTip, 'user_id' | 'tip_key'>

export interface OrgQuotaLimit {
  organization_id: string
  quota_key: string
  limit_value: number | null
}

// Plans-bundles (RFC 0006, migration 00201). Dormant jusqu'à la console P4.
export interface PlanProduct {
  plan_slug: string
  product_key: string
}

export interface PlanBundleFeature {
  plan_slug: string
  product_key: string
  feature_key: string
}

// État d'abonnement résolu (retour jsonb de org_subscription_state, RFC 0006 P4).
export interface OrgSubscriptionStateEntry {
  product_key: string
  status: SubscriptionStatus
  trial_ends_at: string | null
  unit_price: number
  discount_pct: number
  plan_slug: string | null
  features: string[]
}

export interface OrgSubscriptionState {
  organization_id: string
  discount_pct: number | null
  home_product: string | null
  mrr: number
  subscriptions: OrgSubscriptionStateEntry[]
}

// État des entitlements résolu (retour jsonb de org_entitlement_state, RFC 0008 INC 5b).
export type EntitlementStatus = 'active' | 'trial' | 'suspended'
export type PricingKind = 'none' | 'flat' | 'per_unit' | 'metered'
export type PriceUnit = 'month' | 'year' | 'seat' | 'mission' | 'assujetti' | 'client' | 'subsidiary' | 'credit'
export type Enforcement = 'soft' | 'hard'

export interface OrgEntitlementEntry {
  key: string
  status: EntitlementStatus
  trial_ends_at: string | null
  capability: string | null
  limit_value: number | null
  pricing_kind: PricingKind
  price_amount: number | null
  price_unit: PriceUnit | null
  included_qty: number | null
  discount_pct: number
  enforcement: Enforcement
  source: string
}

export interface OrgEntitlementState {
  organization_id: string
  discount_pct: number | null
  home_product: string | null
  mrr: number
  entitlements: OrgEntitlementEntry[]
  gate_policy: Record<string, Enforcement>
}

// Template de parcours par cabinet (RFC 0009, migration 00251).
export interface OrganizationWorkflowTemplate {
  id: string
  organization_id: string
  name: string
  disabled_steps: string[]
  is_default: boolean
  created_at: string
  updated_at: string
  updated_by: string | null
}
export interface OrganizationWorkflowTemplateInsert {
  organization_id: string
  name: string
  disabled_steps?: string[]
  is_default?: boolean
  updated_by?: string | null
}
export type OrganizationWorkflowTemplateUpdate = Partial<OrganizationWorkflowTemplateInsert>

export interface Database {
  __InternalSupabase: {
    PostgrestVersion: '12'
  }
  public: {
    Tables: {
      organizations: {
        Row: Organization & Rec
        Insert: OrganizationInsert & Rec
        Update: OrganizationUpdate & Rec
        Relationships: []
      }
      organization_workflow_templates: {
        Row: OrganizationWorkflowTemplate & Rec
        Insert: OrganizationWorkflowTemplateInsert & Rec
        Update: OrganizationWorkflowTemplateUpdate & Rec
        Relationships: []
      }
      products: {
        Row: Product & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      product_features: {
        Row: ProductFeature & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      product_capability: {
        Row: ProductCapability & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      org_subscriptions: {
        Row: OrgSubscription & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      org_subscription_features: {
        Row: OrgSubscriptionFeature & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      plan_quotas: {
        Row: PlanQuota & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      platform_password_policy: {
        Row: PlatformPasswordPolicy & Rec
        Insert: never & Rec
        Update: PlatformPasswordPolicyUpdate & Rec
        Relationships: []
      }
      user_dismissed_tips: {
        Row: UserDismissedTip & Rec
        Insert: UserDismissedTipInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      org_quota_limits: {
        Row: OrgQuotaLimit & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      plan_products: {
        Row: PlanProduct & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      plan_bundle_features: {
        Row: PlanBundleFeature & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      organization_relationships: {
        Row: OrganizationRelationship & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      tenant_configs: {
        Row: TenantConfig & Rec
        Insert: TenantConfigInsert & Rec
        Update: TenantConfigUpdate & Rec
        Relationships: []
      }
      users: {
        Row: User & Rec
        Insert: UserInsert & Rec
        Update: UserUpdate & Rec
        Relationships: []
      }
      platform_roles: {
        Row: PlatformRole & Rec
        Insert: PlatformRoleInsert & Rec
        Update: PlatformRoleUpdate & Rec
        Relationships: []
      }
      user_platform_roles: {
        Row: UserPlatformRole & Rec
        Insert: UserPlatformRoleInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      frameworks: {
        Row: Framework & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      domains: {
        Row: Domain & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      controls: {
        Row: Control & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      questionnaire_templates: {
        Row: QuestionnaireTemplate & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      questions: {
        Row: Question & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      control_mappings: {
        Row: ControlMapping & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      cabinet_clients: {
        Row: CabinetClient & Rec
        Insert: CabinetClientInsert & Rec
        Update: CabinetClientUpdate & Rec
        Relationships: []
      }
      control_checks: {
        Row: ControlCheck & Rec
        Insert: Partial<ControlCheck> & Rec
        Update: Partial<ControlCheck> & Rec
        Relationships: []
      }
      connector_integrations: {
        Row: ConnectorIntegration & Rec
        Insert: Partial<ConnectorIntegration> & Rec
        Update: Partial<ConnectorIntegration> & Rec
        Relationships: []
      }
      evidence_results: {
        Row: EvidenceResult & Rec
        Insert: Partial<EvidenceResult> & Rec
        Update: Partial<EvidenceResult> & Rec
        Relationships: []
      }
      support_requests: {
        Row: SupportRequest & Rec
        Insert: SupportRequestInsert & Rec
        Update: SupportRequestUpdate & Rec
        Relationships: []
      }
      support_messages: {
        Row: SupportMessage & Rec
        Insert: SupportMessageInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      help_articles: {
        Row: HelpArticle & Rec
        Insert: HelpArticleInsert & Rec
        Update: HelpArticleUpdate & Rec
        Relationships: []
      }
      onboarding_tours_seen: {
        Row: { user_id: string; tour_id: string; seen_at: string } & Rec
        Insert: { user_id: string; tour_id: string; seen_at?: string } & Rec
        Update: { seen_at?: string } & Rec
        Relationships: []
      }
      demo_preferences: {
        Row: { user_id: string; lens_on: boolean; updated_at: string } & Rec
        Insert: { user_id: string; lens_on?: boolean; updated_at?: string } & Rec
        Update: { lens_on?: boolean; updated_at?: string } & Rec
        Relationships: []
      }
      evidence_items: {
        Row: EvidenceItem & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      evidence_catalog: {
        Row: EvidenceCatalogItem & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      mission_evidence_requests: {
        Row: MissionEvidenceRequest & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      missions: {
        Row: Mission & Rec
        Insert: MissionInsert & Rec
        Update: MissionUpdate & Rec
        Relationships: []
      }
      mission_members: {
        Row: MissionMember & Rec
        Insert: MissionMemberInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      mission_control_assignments: {
        Row: MissionControlAssignment & Rec
        Insert: MissionControlAssignmentInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      control_assessments: {
        Row: ControlAssessment & Rec
        Insert: ControlAssessmentInsert & Rec
        Update: ControlAssessmentUpdate & Rec
        Relationships: []
      }
      assessment_validations: {
        Row: AssessmentValidation & Rec
        Insert: AssessmentValidationInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      mission_status_events: {
        Row: MissionStatusEvent & Rec
        Insert: MissionStatusEventInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      questionnaire_instances: {
        Row: QuestionnaireInstance & Rec
        Insert: QuestionnaireInstanceInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      questionnaire_responses: {
        Row: QuestionnaireResponse & Rec
        Insert: QuestionnaireResponseInsert & Rec
        Update: QuestionnaireResponseUpdate & Rec
        Relationships: []
      }
      documents: {
        Row: Document & Rec
        Insert: DocumentInsert & Rec
        Update: Partial<DocumentInsert> & Rec
        Relationships: []
      }
      comments: {
        Row: Comment & Rec
        Insert: CommentInsert & Rec
        Update: CommentUpdate & Rec
        Relationships: []
      }
      reports: {
        Row: Report & Rec
        Insert: ReportInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      notifications: {
        Row: Notification & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      notification_preferences: {
        Row: NotificationPreferences & Rec
        Insert: NotificationPreferences & Rec
        Update: Partial<NotificationPreferences> & Rec
        Relationships: []
      }
      assujetti_review_cycles: {
        Row: AssujettiReviewCycle & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      regulatory_catalog: {
        Row: RegulatoryCatalogItem & Rec
        Insert: never & Rec
        Update: never & Rec
        Relationships: []
      }
      control_planning: {
        Row: ControlPlanning & Rec
        Insert: ControlPlanningInsert & Rec
        Update: ControlPlanningUpdate & Rec
        Relationships: []
      }
      client_contacts: {
        Row: ClientContact & Rec
        Insert: ClientContactInsert & Rec
        Update: ClientContactUpdate & Rec
        Relationships: []
      }
      client_mission_access: {
        Row: ClientMissionAccess & Rec
        Insert: Partial<ClientMissionAccess> & Rec
        Update: Partial<ClientMissionAccess> & Rec
        Relationships: []
      }
      interview_schedules: {
        Row: InterviewSchedule & Rec
        Insert: InterviewScheduleInsert & Rec
        Update: InterviewScheduleUpdate & Rec
        Relationships: []
      }
      mission_exclusions: {
        Row: MissionExclusion & Rec
        Insert: MissionExclusionInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      mission_risks: {
        Row: MissionRisk & Rec
        Insert: MissionRiskInsert & Rec
        Update: MissionRiskUpdate & Rec
        Relationships: []
      }
      audit_history: {
        Row: AuditHistoryEntry & Rec
        Insert: AuditHistoryInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      question_controls: {
        Row: QuestionControlLink & Rec
        Insert: QuestionControlLinkInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      assessment_findings: {
        Row: AssessmentFinding & Rec
        Insert: AssessmentFindingInsert & Rec
        Update: AssessmentFindingUpdate & Rec
        Relationships: []
      }
      finding_templates: {
        Row: FindingTemplate & Rec
        Insert: FindingTemplateInsert & Rec
        Update: FindingTemplateUpdate & Rec
        Relationships: []
      }
      control_comments: {
        Row: ControlCommentRow & Rec
        Insert: ControlCommentInsert & Rec
        Update: ControlCommentUpdate & Rec
        Relationships: []
      }
      questionnaire_response_comments: {
        Row: QuestionnaireResponseCommentRow & Rec
        Insert: QuestionnaireResponseCommentInsert & Rec
        Update: QuestionnaireResponseCommentUpdate & Rec
        Relationships: []
      }
      audit_topics: {
        Row: AuditTopic & Rec
        Insert: AuditTopicInsert & Rec
        Update: AuditTopicUpdate & Rec
        Relationships: []
      }
      topic_controls: {
        Row: TopicControlLink & Rec
        Insert: TopicControlLinkInsert & Rec
        Update: never & Rec
        Relationships: []
      }
      interview_topics: {
        Row: InterviewTopicLink & Rec
        Insert: InterviewTopicLink & Rec
        Update: never & Rec
        Relationships: []
      }
      interview_actors: {
        Row: InterviewActorLink & Rec
        Insert: InterviewActorLink & Rec
        Update: never & Rec
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      get_reprise_candidates: {
        Args: { p_client_org_id: string; p_framework_id: string }
        Returns: {
          mission_id: string
          name: string
          framework_id: string
          framework_name: string
          same_framework: boolean
          closed_at: string
          lead_auditor_name: string | null
          rated_count: number
          evidence_count: number
          expired_count: number
          linked_count: number
          eligible: boolean
        }[]
      }
      can_view_entity_history: {
        Args: Record<string, never>
        Returns: boolean
      }
      get_entity_compliance: {
        Args: { p_client_org_id: string }
        Returns: {
          mission_id: string
          name: string
          framework_id: string
          framework_name: string
          status: MissionStatus
          started_on: string | null
          closed_at: string | null
          score: number | null
          rated_count: number
          reprise_source_name: string | null
          reprise_mode: MissionRepriseMode | null
          reprise_confirmed: number | null
          reprise_pending: number | null
          reprise_until: string | null
        }[]
      }
      get_entity_evidence: {
        Args: { p_client_org_id: string }
        Returns: {
          document_id: string
          file_name: string
          mission_id: string
          mission_name: string
          framework_name: string
          control_code: string | null
          valid_until: string | null
          uploaded_at: string
          carried: boolean
        }[]
      }
      get_reprise_source: {
        Args: { p_mission_id: string }
        Returns: {
          mission_id: string
          name: string
          framework_name: string
          same_framework: boolean
          closed_at: string
          reprise_mode: MissionRepriseMode | null
        }[]
      }
      get_reprise_progress: {
        Args: { p_mission_id: string }
        Returns: { unchanged: number; modified: number; pending: number }[]
      }
      get_reprise_baseline: {
        Args: { p_mission_id: string; p_control_id: string }
        Returns: {
          source_control_id: string
          source_control_code: string
          source_control_name: string
          relationship: 'same' | 'equivalent' | 'partial'
          conformity_level: string | null
          observations: string | null
          findings: unknown
        }[]
      }
      get_control_mappings_among: {
        Args: { p_control_ids: string[] }
        Returns: {
          source_control_id: string
          target_control_id: string
          relationship: string
          notes: string | null
        }[]
      }
      get_subsidiary_ids: {
        Args: { parent_id: string }
        Returns: string[]
      }
      get_regulator_action_tracking: {
        Args: { p_entity_id?: string | null }
        Returns: {
          id: string
          code: string
          source: string
          mission_id: string | null
          mission_name: string | null
          entity_id: string
          entity_name: string
          control_code: string | null
          control_name: string | null
          finding_classification: string
          description: string
          recommendation: string | null
          risk: string | null
          deadline: string | null
          client_target_date: string | null
          status: string
          verification_status: string
          escalated: boolean
          created_at: string
        }[]
      }
      user_belongs_to_cabinet: {
        Args: { p_cabinet_id: string }
        Returns: boolean
      }
      org_mrr: {
        Args: { p_org: string }
        Returns: number
      }
      platform_mrr: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      org_subscription_state: {
        Args: { p_org: string }
        Returns: OrgSubscriptionState
      }
      org_entitlement_state: {
        Args: { p_org: string }
        Returns: OrgEntitlementState
      }
      org_effective_quota: {
        Args: Record<PropertyKey, never>
        Returns: { users: number | null; missions: number | null }
      }
      admin_cron_status: {
        Args: Record<PropertyKey, never>
        Returns: { jobname: string; schedule: string; active: boolean; last_run_at: string | null; last_status: string | null; last_duration_ms: number | null }[]
      }
      admin_org_scores: {
        Args: Record<PropertyKey, never>
        Returns: { org_id: string; posture: number | null; measured_axes: number; total_ctrl: number; approved_ctrl: number }[]
      }
      org_has_entitlement: {
        Args: { p_org: string; p_key: string }
        Returns: boolean
      }
      verify_entitlement_invariance: {
        Args: Record<PropertyKey, never>
        Returns: { org_id: string; capability: string; in_entitlements: boolean; in_capabilities: boolean }[]
      }
      my_capabilities: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      my_vocab: {
        Args: Record<PropertyKey, never>
        Returns: { key: string; value: string }[]
      }
      my_features: {
        Args: Record<PropertyKey, never>
        Returns: { slug: string; source: string }[]
      }
      get_my_vendors: {
        Args: Record<PropertyKey, never>
        Returns: {
          relationship_id: string
          organization_id: string
          name: string
          sector: string | null
          services: string | null
          data_access_level: string
          criticality: string
          qualification_status: string
          valid_until: string | null
          next_assessment_at: string | null
        }[]
      }
      create_vendor_assessment: {
        Args: { p_relationship: string; p_framework: string }
        Returns: string
      }
      set_vendor_evaluation: {
        Args: { p_assessment: string; p_control: string; p_level: string; p_note?: string }
        Returns: undefined
      }
      get_vendor_assessments: {
        Args: { p_relationship: string }
        Returns: {
          id: string; framework_id: string; framework_name: string; status: string
          score: number | null; verdict: string | null; assessed_at: string | null
          valid_until: string | null; created_at: string
        }[]
      }
      get_vendor_assessment_detail: {
        Args: { p_assessment: string }
        Returns: {
          control_id: string; control_code: string; control_name: string
          domain_code: string; domain_name: string; dimension: string | null; conformity_level: string | null
        }[]
      }
      close_vendor_assessment: {
        Args: { p_assessment: string; p_valid_months?: number }
        Returns: { score: number; verdict: string }[]
      }
      add_vendor_finding: {
        Args: { p_assessment: string; p_classification: string; p_description: string; p_control?: string; p_risk?: string; p_recommendation?: string; p_priority?: string }
        Returns: string
      }
      delete_vendor_finding: {
        Args: { p_finding: string }
        Returns: undefined
      }
      get_vendor_findings: {
        Args: { p_assessment: string }
        Returns: {
          id: string; control_id: string | null; control_code: string | null
          classification: string; description: string; risk: string | null
          recommendation: string | null; priority: string | null; created_at: string
        }[]
      }
      request_vendor_self_assessment: {
        Args: { p_assessment: string }
        Returns: undefined
      }
      submit_vendor_self_assessment: {
        Args: { p_assessment: string }
        Returns: undefined
      }
      set_vendor_self_evaluation: {
        Args: { p_assessment: string; p_control: string; p_level: string; p_note?: string }
        Returns: undefined
      }
      get_my_vendor_self_assessments: {
        Args: Record<PropertyKey, never>
        Returns: { id: string; framework_name: string; vendor_name: string; status: string; created_at: string }[]
      }
      get_my_vendor_self_assessment_detail: {
        Args: { p_assessment: string }
        Returns: {
          control_id: string; control_code: string; control_name: string
          domain_code: string; domain_name: string; conformity_level: string | null; status: string
        }[]
      }
      add_vendor_evidence: {
        Args: { p_assessment: string; p_control: string; p_path: string; p_name: string }
        Returns: string
      }
      get_vendor_evidence: {
        Args: { p_assessment: string }
        Returns: { id: string; control_id: string | null; file_path: string; file_name: string; created_at: string }[]
      }
      delete_vendor_evidence: {
        Args: { p_evidence: string }
        Returns: undefined
      }
      get_plan_contents: {
        Args: { p_plan: string }
        Returns: { modules: string[]; features: string[]; quotas: { key: string; limit: number | null }[] }
      }
      apply_plan: {
        Args: { p_org: string; p_plan: string }
        Returns: undefined
      }
      provision_org_baseline: {
        Args: { p_org: string }
        Returns: undefined
      }
      promote_mission_risk: {
        Args: {
          p_mission_risk_id: string
          p_dimension: ScoreDimension
          p_likelihood: number
          p_impact: number
          p_vulnerability?: string | null
          p_threat_ref?: string | null
          p_feared_event_ref?: string | null
        }
        Returns: string
      }
      promote_finding: {
        Args: {
          p_finding_id: string
          p_dimension?: ScoreDimension | null
          p_likelihood?: number | null
          p_impact?: number | null
          p_vulnerability?: string | null
          p_threat_ref?: string | null
          p_feared_event_ref?: string | null
        }
        Returns: string
      }
      promote_findings_bulk: {
        Args: { p_mission_id: string }
        Returns: number
      }
      auto_promote_mission_findings: {
        Args: { p_mission_id: string }
        Returns: number
      }
      get_scenario_provenance: {
        Args: { p_scenario_id: string }
        Returns: { origin_type: string; origin_label: string | null; mission_id: string | null; mission_name: string | null }[]
      }
      get_control_policies: {
        Args: { p_control_id: string }
        Returns: { policy_id: string; title: string; status: string; applied: boolean }[]
      }
      can_supervise_org: {
        Args: { p_org: string }
        Returns: boolean
      }
      request_risk_treatment: {
        Args: { p_scenario: string; p_description: string; p_control_id?: string | null; p_due_date?: string | null }
        Returns: string
      }
      create_supervised_scenario: {
        Args: { p_org: string; p_title: string; p_dimension: string; p_likelihood: number; p_impact: number; p_description?: string | null; p_vulnerability?: string | null; p_treatment?: string; p_threat_ref?: string | null; p_feared_event_ref?: string | null }
        Returns: string
      }
      verify_risk_treatment: {
        Args: { p_action: string; p_decision: string }
        Returns: undefined
      }
      get_supervisor_directives: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string; organization_id: string; org_name: string; risk_scenario_id: string
          scenario_title: string | null; description: string; due_date: string | null
          status: string; verification_status: string; created_at: string
          client_response: string | null; client_responded_at: string | null; evidence_count: number
        }[]
      }
      respond_risk_directive: {
        Args: { p_action: string; p_status: string; p_note?: string | null }
        Returns: undefined
      }
      add_directive_evidence: {
        Args: { p_action: string; p_path: string; p_name: string }
        Returns: string
      }
      get_directive_evidence: {
        Args: { p_action: string }
        Returns: { id: string; file_path: string; file_name: string; uploaded_by: string | null; created_at: string }[]
      }
      get_scenario_templates: {
        Args: { p_sector?: string | null }
        Returns: {
          id: string; owner_org_id: string | null; sectors: string[]; title: string; dimension: string | null
          suggested_likelihood: number; suggested_impact: number
          threat_ref: string | null; feared_event_ref: string | null; vulnerability: string | null
        }[]
      }
      get_scenario_template_nodes: {
        Args: { p_template: string }
        Returns: { node_type: string; label: string; position: number }[]
      }
      get_sectors: {
        Args: { p_include_inactive?: boolean }
        Returns: {
          id: string; owner_org_id: string | null; label: string; kind: string
          is_active: boolean; sort_order: number | null
        }[]
      }
      get_sector_usage: {
        Args: { p_label: string }
        Returns: { entities: number; templates: number; assignments: number }[]
      }
      reassign_sector: {
        Args: { p_from: string; p_to: string }
        Returns: undefined
      }
      get_national_regul_summary: {
        Args: { p_from?: string | null; p_to?: string | null }
        Returns: Record<string, unknown>
      }
      get_national_risk_summary: {
        Args: { p_from?: string | null; p_to?: string | null }
        Returns: Record<string, unknown>
      }
      get_supervised_scenario_detail: {
        Args: { p_scenario: string }
        Returns: {
          id: string; title: string; org_name: string; org_is_iic: boolean
          inherent_likelihood: number; inherent_impact: number
          treatment: string; lifecycle_status: string; next_review_at: string | null
          feared_label: string | null; asset_name: string | null; measures: string[]
        }[]
      }
      get_audited_org_risks: {
        Args: { p_mission_id: string }
        Returns: {
          id: string; title: string; dimension: string | null
          inherent_likelihood: number; inherent_impact: number
          treatment: string; threat_ref: string | null; feared_event_ref: string | null
          vulnerability: string | null; asset_name: string | null
        }[]
      }
      get_supervised_org_portfolio: {
        Args: Record<PropertyKey, never>
        Returns: {
          organization_id: string; org_name: string; sector: string | null; is_iic: boolean
          scenario_count: number; above_threshold: number; overdue_reviews: number
          avg_exposure: number; max_exposure: number; pending_directives: number
        }[]
      }
      get_supervised_risks: {
        Args: { p_org_id?: string | null }
        Returns: {
          id: string; organization_id: string; org_name: string; org_sector: string | null; org_is_iic: boolean
          title: string; dimension: string | null
          inherent_likelihood: number; inherent_impact: number; treatment: string
          lifecycle_status: string; next_review_at: string | null
          threat_ref: string | null; feared_event_ref: string | null
          vulnerability: string | null; asset_name: string | null; source: string
        }[]
      }
      get_supervised_plan: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string; organization_id: string; org_name: string; org_sector: string | null; org_is_iic: boolean
          risk_scenario_id: string
          scenario_title: string | null; description: string; control_code: string | null
          option: string | null; origin: string; due_date: string | null
          status: string; verification_status: string; created_at: string
        }[]
      }
      get_audited_scenario_bowtie: {
        Args: { p_scenario_id: string }
        Returns: {
          barriers: { code: string; name: string; kind: string; effectiveness: number }[]
          policyBarriers: { title: string; kind: string; effectiveness: number }[]
          incidents: { id: string; category: string; severity: string }[]
          linkedIncidentIds: string[]
          scenarioIncidentIds: string[]
        }
      }
      get_supervised_scenario_bowtie: {
        Args: { p_scenario_id: string }
        Returns: {
          barriers: { code: string; name: string; kind: string; effectiveness: number }[]
          policyBarriers: { title: string; kind: string; effectiveness: number }[]
          incidents: { id: string; category: string; severity: string }[]
          linkedIncidentIds: string[]
          scenarioIncidentIds: string[]
        }
      }
      get_supervision_assignments: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string; assignee_user_id: string; assignee_name: string; assignee_email: string
          scope_type: string; scope_org_id: string | null; scope_label: string; created_at: string
        }[]
      }
      add_supervision_assignment: {
        Args: { p_user_id: string; p_scope_type: string; p_scope_org_id?: string | null; p_scope_sector?: string | null }
        Returns: string | null
      }
      remove_supervision_assignment: {
        Args: { p_id: string }
        Returns: undefined
      }
    }
    Enums: {
      mission_status: MissionStatus
      mission_role: MissionRole
      assessment_status: AssessmentStatus
      validation_stage: ValidationStage
      validation_decision: ValidationDecision
      report_format: ReportFormat
      report_status: ReportStatus
      risk_level: RiskLevel
      audit_technique: AuditTechnique
      interview_status: InterviewStatus
      campaign_status: CampaignStatus
      observation_response_action: ObservationResponseAction
      relationship_nature: RelationshipNature
      relationship_status: RelationshipStatus
      org_capability: Capability
      capability_status: CapabilityStatus
    }
  }
}

// ============================================================
// Assessment Observations (migration 00061)
// ============================================================

export type ObservationResponseAction = 'modified' | 'kept'

export interface AssessmentObservation {
  id: string
  assessment_id: string
  observation_text: string
  observation_by: string
  observation_at: string
  response_text: string | null
  response_action: ObservationResponseAction | null
  response_by: string | null
  response_at: string | null
  created_at: string
  updated_at: string
}

export interface AssessmentObservationInsert {
  id?: string
  assessment_id: string
  observation_text: string
  observation_by: string
}

export interface AssessmentObservationUpdate {
  response_text?: string
  response_action?: ObservationResponseAction
  response_by?: string
  response_at?: string
}

// ============================================================
// Mission Evidence Overrides (migration 00062)
// ============================================================

export interface MissionEvidenceOverride {
  id: string
  mission_id: string
  evidence_name: string
  is_essential: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface MissionEvidenceOverrideInsert {
  id?: string
  mission_id: string
  evidence_name: string
  is_essential: boolean
  created_by?: string | null
}

// ============================================================
// Audit Campaigns (migration 00059)
// ============================================================

export type CampaignStatus = 'draft' | 'active' | 'completed'

export interface AuditCampaign {
  id: string
  organization_id: string
  framework_id: string
  name: string
  period_label: string
  period_start: string
  period_end: string
  status: CampaignStatus
  created_at: string
}

export interface AuditCampaignInsert {
  id?: string
  organization_id: string
  framework_id: string
  name: string
  period_label: string
  period_start: string
  period_end: string
  status?: CampaignStatus
}

export interface AuditCampaignUpdate {
  name?: string
  period_label?: string
  period_start?: string
  period_end?: string
  status?: CampaignStatus
}

// ===== Gëstu Risk (RFC 0004, migrations 00183-00184) =====
// (dimension = type ScoreDimension déjà défini plus haut, cf. migration 00159.)
export interface RiskCatalogEntry {
  id: string
  kind: 'source_de_risque' | 'evenement_redoute' | 'menace_type'
  code: string
  label: string
  framework: 'ebios_rm' | 'iso_27005'
  description: string | null
  created_at: string
}

export interface BusinessValue {
  id: string
  organization_id: string
  name: string
  description: string | null
  dimension: ScoreDimension | null
  criticality: 'eleve' | 'standard'
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface RiskAsset {
  id: string
  organization_id: string
  name: string
  category: 'application' | 'data' | 'infrastructure' | 'third_party' | 'process' | 'people' | 'site'
  criticality: 'eleve' | 'standard'
  business_value_id: string | null
  entity_id: string | null
  description: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface RiskScenario {
  id: string
  organization_id: string
  title: string
  description: string | null
  dimension: ScoreDimension | null
  business_value_id: string | null
  asset_id: string | null
  source_ref: string | null
  feared_event_ref: string | null
  threat_ref: string | null
  vulnerability: string | null
  inherent_likelihood: number
  inherent_impact: number
  treatment: 'accept' | 'reduce' | 'transfer' | 'avoid' | 'untreated'
  treatment_status: 'open' | 'in_progress' | 'done'
  lifecycle_status: RiskLifecycleStatus
  review_frequency_months: number | null
  last_reviewed_at: string | null
  next_review_at: string | null
  owner_user_id: string | null
  due_date: string | null
  source_mission_id: string | null
  source_risk_id: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type RiskLifecycleStatus =
  | 'identified' | 'analysed' | 'evaluated' | 'treatment_planned'
  | 'in_treatment' | 'residual_accepted' | 'monitored' | 'closed' | 'reopened'

// RFC 0017 Lot 1 : critères de risque par organisation (contexte ISO 27005).
export interface RiskCriteria {
  organization_id: string
  acceptance_threshold: number
  appetite_statement: string | null
  review_default_months: number
  likelihood_labels: string[] | null
  impact_labels: string[] | null
  /** Auto-promotion des constats au registre à la clôture (RFC 0017, migration 00331). */
  auto_promote_findings?: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface RiskControlLink {
  id: string
  organization_id: string
  risk_scenario_id: string
  control_id: string
  kind: 'preventive' | 'detective' | 'corrective'
  applicability_justification: string | null
  created_at: string
}

// RFC 0017 Lot 2 : action de traitement d'un scénario de risque.
export type RiskActionStatus = 'todo' | 'in_progress' | 'done' | 'cancelled'
export type RiskActionOrigin = 'internal' | 'supervisor_directive'
export type RiskActionVerification = 'pending' | 'verified' | 'rejected'

export interface RiskTreatmentAction {
  id: string
  organization_id: string
  risk_scenario_id: string
  description: string
  option: 'reduce' | 'transfer' | 'avoid' | 'accept' | null
  control_id: string | null
  owner_user_id: string | null
  due_date: string | null
  status: RiskActionStatus
  cost_estimate: number | null
  origin: RiskActionOrigin
  requested_by: string | null
  verification_status: RiskActionVerification
  verified_by: string | null
  verified_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

// RFC 0017 G2 : causes & conséquences multiples du nœud papillon.
export type RiskNodeType = 'cause' | 'consequence'

export interface RiskScenarioNode {
  id: string
  organization_id: string
  risk_scenario_id: string
  node_type: RiskNodeType
  label: string
  catalog_ref: string | null
  position: number
  created_by: string | null
  created_at: string
}

// RFC 0017 Lot 3 : acceptation formelle du risque résiduel.
export type RiskAcceptanceStatus = 'active' | 'expired' | 'revoked' | 'superseded'

export interface RiskAcceptance {
  id: string
  organization_id: string
  risk_scenario_id: string
  residual_level: number
  accepted_by: string | null
  accepted_at: string
  justification: string | null
  valid_until: string | null
  is_derogation: boolean
  status: RiskAcceptanceStatus
  created_by: string | null
  created_at: string
  updated_at: string
}

// RFC 0017 Lot 4 : revue périodique d'un scénario de risque.
export type RiskReviewDecision = 'maintain' | 'retreat' | 'accept' | 'close' | 'reopen'

export interface RiskReview {
  id: string
  organization_id: string
  risk_scenario_id: string
  reviewed_by: string | null
  reviewed_at: string
  decision: RiskReviewDecision
  inherent_level: number | null
  residual_level: number | null
  notes: string | null
  created_at: string
}

export type IncidentCategory = 'intrusion' | 'ransomware' | 'fuite_donnees' | 'deni_service' | 'autre'
export type IncidentSeverity = 'faible' | 'moyen' | 'eleve' | 'critique'

export interface Incident {
  id: string
  entity_id: string
  mission_id: string | null
  declared_by: string | null
  title: string
  category: IncidentCategory
  severity: IncidentSeverity
  status: 'declared' | 'triage' | 'notified' | 'resolved' | 'closed'
  description: string | null
  impact: string | null
  affected_systems: string | null
  detected_at: string | null
  occurred_at: string | null
  declared_at: string
  created_at: string
  updated_at: string
}

/** Liaison explicite incident ↔ scénario de risque (mode hybride, override de l'auto). */
export interface IncidentRiskLink {
  id: string
  organization_id: string
  incident_id: string
  risk_scenario_id: string
  created_at: string
}

// ---- Gëstu Policy (RFC 0005) ----
export type PolicyProvenance = 'native' | 'ai' | 'imported'
export type PolicyStatus = 'draft' | 'in_review' | 'approved' | 'published' | 'revision' | 'retired'
export type PolicyEffectivenessStatus = 'applied' | 'partial' | 'not_verified'
export type EvidenceKind = 'document' | 'policy' | 'record' | 'config'

export interface Policy {
  id: string
  organization_id: string
  title: string
  summary: string | null
  provenance: PolicyProvenance
  status: PolicyStatus
  dimension: ScoreDimension | null
  owner_user_id: string | null
  current_version_id: string | null
  review_period_months: number
  next_review_at: string | null
  approved_at: string | null
  published_at: string | null
  retired_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface PolicyVersion {
  id: string
  policy_id: string
  organization_id: string
  version_label: string
  content: string | null
  file_path: string | null
  change_note: string | null
  approved_by: string | null
  approved_at: string | null
  created_by: string | null
  created_at: string
}

export interface PolicyControlLink {
  id: string
  organization_id: string
  policy_id: string
  control_id: string
  evidence_catalog_id: string | null
  created_at: string
}

export interface PolicyRiskLink {
  id: string
  organization_id: string
  policy_id: string
  risk_scenario_id: string
  kind: 'preventive' | 'detective' | 'corrective'
  created_at: string
}

export interface PolicyAcknowledgement {
  id: string
  organization_id: string
  policy_id: string
  policy_version_id: string
  user_id: string
  acknowledged_at: string
}

export interface PolicyEffectivenessAttestation {
  id: string
  organization_id: string
  policy_id: string
  policy_version_id: string | null
  attested_by: string | null
  status: PolicyEffectivenessStatus
  evidence_note: string | null
  evidence_path: string | null
  attested_at: string
  next_due: string | null
}
