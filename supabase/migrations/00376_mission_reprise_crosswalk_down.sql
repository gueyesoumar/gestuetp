-- Migration 00376 : rollback de la reprise via correspondances (L2)
-- Restaure get_reprise_candidates dans sa version L1 (00375). Les missions déjà créées
-- en reprise inter-référentiels gardent leur lien et leurs preuves copiées.

drop function if exists public.get_reprise_progress(uuid);
drop function if exists public.reprise_decisions(uuid);
drop function if exists public.get_reprise_baseline(uuid, uuid);
drop function if exists public.get_reprise_source(uuid);
drop function if exists public.get_reprise_candidates(uuid, uuid);

create function public.get_reprise_candidates(p_client_org_id uuid, p_framework_id uuid)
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
    m.closed_at,
    nullif(trim(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')), ''),
    (select count(*)::integer from public.control_assessments ca
      where ca.mission_id = m.id and ca.conformity_level is not null),
    (select count(*)::integer from public.documents d
      where d.mission_id = m.id
        and (d.assessment_id is not null or d.control_id is not null
             or d.evidence_item_id is not null or d.description like '[CADRAGE:%')),
    m.closed_at >= now() - make_interval(months => coalesce(v_max, 12))
  from public.missions m
  left join public.users u on u.id = m.lead_auditor_id
  where m.cabinet_id = v_org
    and m.client_id = p_client_org_id
    and m.framework_id = p_framework_id
    and m.status = 'closure'
    and m.is_active
    and not m.is_demo
  order by m.closed_at desc
  limit 5;
end;
$$;

comment on function public.get_reprise_candidates(uuid, uuid) is
  'Missions clôturées de l''organisation de l''appelant sur la même entité et le même référentiel, candidates à la reprise (L1). eligible = dans l''ancienneté maximale de l''organisation.';

revoke all on function public.get_reprise_candidates(uuid, uuid) from public, anon;
grant execute on function public.get_reprise_candidates(uuid, uuid) to authenticated;
