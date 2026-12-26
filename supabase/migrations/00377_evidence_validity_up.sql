-- Migration 00377 : validité des preuves (L3 de la reprise des missions)
--
-- Une preuve (documents) peut porter une date de fin de validité. NULL = sans échéance.
-- À la reprise d'une mission (L1/L2) :
--   - une preuve expirée (valid_until < aujourd'hui) n'est pas reprise ;
--   - si elle répondait à une preuve canonique (evidence_item_id), même référentiel,
--     une demande de mise à jour est créée au démarrage de la nouvelle mission (envoi du
--     questionnaire ou affectation des contrôles), jamais avant ;
--   - une preuve reprise garde sa date de validité.
-- La date est saisie par l'équipe d'audit (policy documents_update_team existante).

alter table public.documents
  add column if not exists valid_until date;

comment on column public.documents.valid_until is
  'Fin de validité de la preuve (L3). NULL = sans échéance. Expirée = non reprise d''une mission à l''autre, redemandée si preuve canonique.';

drop function if exists public.get_reprise_candidates(uuid, uuid);

create function public.get_reprise_candidates(p_client_org_id uuid, p_framework_id uuid)
returns table (
  mission_id uuid,
  name text,
  framework_id uuid,
  framework_name text,
  same_framework boolean,
  closed_at timestamptz,
  lead_auditor_name text,
  rated_count integer,
  evidence_count integer,
  expired_count integer,
  linked_count integer,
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
  with past as (
    select m.id, m.name, m.framework_id, m.closed_at, m.lead_auditor_id
    from public.missions m
    where m.cabinet_id = v_org
      and m.client_id = p_client_org_id
      and m.status = 'closure'
      and m.is_active
      and not m.is_demo
  ),
  target_controls as (
    select c.id from public.controls c
    join public.domains d on d.id = c.domain_id
    where d.framework_id = p_framework_id
  ),
  scored as (
    select
      p.*,
      (select count(*)::integer from public.control_assessments ca
        where ca.mission_id = p.id and ca.conformity_level is not null) as rated,
      (select count(*)::integer from public.documents d
        where d.mission_id = p.id
          and (d.assessment_id is not null or d.control_id is not null
               or d.evidence_item_id is not null or d.description like '[CADRAGE:%')) as evidence,
      (select count(*)::integer from public.documents d
        where d.mission_id = p.id and d.valid_until < current_date
          and (d.assessment_id is not null or d.control_id is not null
               or d.evidence_item_id is not null or d.description like '[CADRAGE:%')) as expired,
      case when p.framework_id = p_framework_id then
        (select count(distinct ca.control_id)::integer from public.control_assessments ca
          where ca.mission_id = p.id and ca.conformity_level is not null)
      else
        (select count(distinct tc.id)::integer
          from target_controls tc
          join public.control_mappings cm
            on cm.relationship in ('equivalent', 'partial')
           and (cm.source_control_id = tc.id or cm.target_control_id = tc.id)
          join public.control_assessments ca
            on ca.mission_id = p.id and ca.conformity_level is not null
           and ca.control_id = case when cm.source_control_id = tc.id
                                    then cm.target_control_id else cm.source_control_id end)
      end as linked
    from past p
  ),
  ranked as (
    select s.*, row_number() over (
      partition by (s.framework_id = p_framework_id)
      order by case when s.framework_id = p_framework_id then 0 else -s.linked end, s.closed_at desc
    ) as rn
    from scored s
    where s.framework_id = p_framework_id or s.linked > 0
  )
  select
    r.id, r.name, r.framework_id, f.name, r.framework_id = p_framework_id, r.closed_at,
    nullif(trim(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')), ''),
    r.rated, r.evidence, r.expired, r.linked,
    r.closed_at >= now() - make_interval(months => coalesce(v_max, 12))
  from ranked r
  join public.frameworks f on f.id = r.framework_id
  left join public.users u on u.id = r.lead_auditor_id
  where r.rn <= 5
  order by r.framework_id = p_framework_id desc, r.linked desc, r.closed_at desc;
end;
$$;

comment on function public.get_reprise_candidates(uuid, uuid) is
  'Missions clôturées de l''organisation de l''appelant sur la même entité : même référentiel (L1) ou autre référentiel relié par control_mappings equivalent/partial (L2). linked_count = contrôles du référentiel cible couverts. expired_count = preuves expirées, non reprises (L3). eligible = dans l''ancienneté maximale.';

revoke all on function public.get_reprise_candidates(uuid, uuid) from public, anon;
grant execute on function public.get_reprise_candidates(uuid, uuid) to authenticated;

