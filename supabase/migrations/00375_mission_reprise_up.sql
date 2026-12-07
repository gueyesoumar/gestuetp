-- Migration 00375 : reprise d'une mission précédente, même référentiel (L1)
--
-- Une mission porte toujours sur un seul référentiel. À la création, si la même
-- organisation auditrice a déjà clôturé une mission sur la même entité et le même
-- référentiel, elle peut en reprendre le travail :
--   - full     : cotations et constats proposés contrôle par contrôle (à confirmer)
--                + preuves copiées dans la nouvelle mission
--   - evidence : preuves copiées seulement, toutes les cotations sont à établir
--   - NULL     : aucune reprise
-- Le lien vers la mission source réutilise missions.review_of_mission_id (00364) :
-- la revue périodique Regul est un cas particulier de reprise complète.
--
-- Décisions actées : reprise toujours à confirmer (D1), même organisation auditrice
-- et même entité uniquement (D2), ancienneté maximale réglable par l'organisation,
-- 12 mois par défaut (D3).

-- 1. Mode de reprise de la mission
alter table public.missions
  add column if not exists reprise_mode text
  check (reprise_mode in ('full', 'evidence'));

comment on column public.missions.reprise_mode is
  'Reprise de la mission review_of_mission_id (L1) : full (cotations à confirmer + preuves) / evidence (preuves seules). NULL = aucune reprise.';

-- Les revues périodiques déjà lancées (n°18) sont des reprises complètes.
update public.missions
set reprise_mode = 'full'
where review_of_mission_id is not null and reprise_mode is null;

comment on column public.missions.review_of_mission_id is
  'Mission précédente reprise par celle-ci (revue périodique n°18 ou reprise L1, voir reprise_mode). NULL = mission ordinaire.';

-- 2. Ancienneté maximale d'une mission reprise, réglable par l'organisation (D3)
alter table public.organizations
  add column if not exists reprise_max_age_months smallint not null default 12
  check (reprise_max_age_months between 1 and 36);

comment on column public.organizations.reprise_max_age_months is
  'Ancienneté maximale (mois) d''une mission clôturée pour pouvoir être reprise (L1, décision D3). Défaut 12.';

-- 3. Traçabilité des preuves reprises
alter table public.documents
  add column if not exists carried_from_document_id uuid
  references public.documents(id) on delete set null;

create index if not exists idx_documents_carried_from on public.documents(carried_from_document_id)
  where carried_from_document_id is not null;

comment on column public.documents.carried_from_document_id is
  'Preuve reprise d''une mission précédente (L1) : document d''origine. Le fichier est copié sous missions/<nouvelle mission>/.';

-- 4. Missions candidates à la reprise
-- SECURITY DEFINER : le créateur d'une mission n'est pas forcément membre des missions
-- passées, que les RLS de missions lui masqueraient. Le cloisonnement est fait ici :
-- organisation de l'appelant uniquement (D2), permission can_create_mission requise,
-- métadonnées seulement (nom, date, décomptes), jamais le contenu des évaluations.
create or replace function public.get_reprise_candidates(p_client_org_id uuid, p_framework_id uuid)
returns table (
  mission_id uuid,
  name text,
  closed_at timestamptz,
  lead_auditor_name text,
  rated_count integer,
  evidence_count integer,
  eligible boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_organization_id();
  v_user uuid := public.get_my_user_id();
  v_max smallint;
begin
  if v_org is null or v_user is null
     or not public.user_has_cabinet_permission(v_user, 'can_create_mission') then
    return;
  end if;

  select o.reprise_max_age_months into v_max from public.organizations o where o.id = v_org;

  return query
  select
    m.id,
    m.name,
    m.updated_at,
    nullif(trim(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')), ''),
    (select count(*)::integer from public.control_assessments ca
      where ca.mission_id = m.id and ca.conformity_level is not null),
    (select count(*)::integer from public.documents d
      where d.mission_id = m.id
        and (d.assessment_id is not null or d.control_id is not null
             or d.evidence_item_id is not null or d.description like '[CADRAGE:%')),
    m.updated_at >= now() - make_interval(months => coalesce(v_max, 12))
  from public.missions m
  left join public.users u on u.id = m.lead_auditor_id
  where m.cabinet_id = v_org
    and m.client_id = p_client_org_id
    and m.framework_id = p_framework_id
    and m.status = 'closure'
    and m.is_active
    and not m.is_demo
  order by m.updated_at desc
  limit 5;
end;
$$;

comment on function public.get_reprise_candidates(uuid, uuid) is
  'Missions clôturées de l''organisation de l''appelant sur la même entité et le même référentiel, candidates à la reprise (L1). eligible = dans l''ancienneté maximale de l''organisation.';

revoke all on function public.get_reprise_candidates(uuid, uuid) from public, anon;
grant execute on function public.get_reprise_candidates(uuid, uuid) to authenticated;
