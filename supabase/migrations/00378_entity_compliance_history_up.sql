-- Migration 00378 : historique de conformité d'une entité (L4 de la reprise des missions)
--
-- Vue « Historique de conformité » de la fiche client (Comply) et du dossier assujetti
-- (Regul) : missions de l'organisation sur l'entité, par référentiel, avec score, état
-- de la reprise et délai de reprise ; registre des preuves avec leur validité.
--
-- SECURITY DEFINER : vue d'ensemble de l'organisation sur l'entité, au-delà des seules
-- missions dont l'appelant est membre. Cloisonnement : missions de l'organisation de
-- l'appelant uniquement (cabinet_id), jamais celles d'une autre organisation sur la même
-- entité (D2). Réservé au personnel habilité : can_manage_clients, can_view_entity_detail
-- ou can_create_mission. Métadonnées seulement : ni contenu de preuve, ni constat.

create or replace function public.can_view_entity_history()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.get_my_organization_id() is not null
     and public.get_my_user_id() is not null
     and (public.user_has_cabinet_permission(public.get_my_user_id(), 'can_manage_clients')
       or public.user_has_cabinet_permission(public.get_my_user_id(), 'can_view_entity_detail')
       or public.user_has_cabinet_permission(public.get_my_user_id(), 'can_create_mission'));
$$;

comment on function public.can_view_entity_history() is
  'L4 : l''appelant peut consulter l''historique de conformité des entités de son organisation.';

revoke all on function public.can_view_entity_history() from public, anon;
grant execute on function public.can_view_entity_history() to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Missions de l'entité, par référentiel
-- ---------------------------------------------------------------------------
-- score : moyenne pondérée c=100, lc=75, pc=50, nc=0 (n/a exclu), comme close-mission.
-- reprise_pending : contrôles ayant une évaluation précédente, encore non tranchés
-- (reprise_decisions, 00376 ; même calcul que le bandeau de la mission).
create or replace function public.get_entity_compliance(p_client_org_id uuid)
returns table (
  mission_id uuid,
  name text,
  framework_id uuid,
  framework_name text,
  status text,
  started_on date,
  closed_at timestamptz,
  score integer,
  rated_count integer,
  reprise_source_name text,
  reprise_mode text,
  reprise_confirmed integer,
  reprise_pending integer,
  reprise_until date
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_organization_id();
  v_max smallint;
begin
  if not public.can_view_entity_history() then
    return;
  end if;
  select o.reprise_max_age_months into v_max from public.organizations o where o.id = v_org;

  return query
  select
    m.id, m.name, m.framework_id, f.name, m.status::text, m.start_date,
    case when m.status = 'closure' then m.closed_at end,
    sc.score, sc.rated,
    src.name, m.reprise_mode,
    case when m.reprise_mode = 'full' then rp.confirmed end,
    case when m.reprise_mode = 'full' then rp.pending end,
    case when m.status = 'closure' and m.is_active
         then (m.closed_at + make_interval(months => coalesce(v_max, 12)))::date end
  from public.missions m
  join public.frameworks f on f.id = m.framework_id
  left join public.missions src on src.id = m.review_of_mission_id and src.cabinet_id = m.cabinet_id
  cross join lateral (
    select
      round(avg(case ca.conformity_level when 'c' then 100 when 'lc' then 75 when 'pc' then 50 when 'nc' then 0 end))::integer as score,
      count(*) filter (where ca.conformity_level is not null)::integer as rated
    from public.control_assessments ca
    where ca.mission_id = m.id
  ) sc
  cross join lateral (
    select
      count(*) filter (where d.review_delta is not null)::integer as confirmed,
      count(*) filter (where d.review_delta is null)::integer as pending
    from public.reprise_decisions(m.id) d
  ) rp
  where m.cabinet_id = v_org
    and m.client_id = p_client_org_id
    and not m.is_demo
  order by f.name, m.start_date desc nulls last, m.created_at desc
  limit 100;
end;
$$;

comment on function public.get_entity_compliance(uuid) is
  'L4 : missions de l''organisation de l''appelant sur une entité, avec score, état de reprise et délai de reprise.';

revoke all on function public.get_entity_compliance(uuid) from public, anon;
grant execute on function public.get_entity_compliance(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Registre des preuves de l'entité
-- ---------------------------------------------------------------------------
-- Une preuve reprise dans une mission suivante n'apparaît qu'une fois : seule la copie
-- la plus récente (non reprise à son tour) est listée.
create or replace function public.get_entity_evidence(p_client_org_id uuid)
returns table (
  document_id uuid,
  file_name text,
  mission_id uuid,
  mission_name text,
  framework_name text,
  control_code text,
  valid_until date,
  uploaded_at timestamptz,
  carried boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org uuid := public.get_my_organization_id();
begin
  if not public.can_view_entity_history() then
    return;
  end if;

  return query
  select d.id, d.file_name, m.id, m.name, f.name, c.code, d.valid_until, d.created_at,
         d.carried_from_document_id is not null
  from public.documents d
  join public.missions m on m.id = d.mission_id
  join public.frameworks f on f.id = m.framework_id
  left join public.control_assessments ca on ca.id = d.assessment_id
  left join public.controls c on c.id = coalesce(d.control_id, ca.control_id)
  where m.cabinet_id = v_org
    and m.client_id = p_client_org_id
    and not m.is_demo
    and (d.assessment_id is not null or d.control_id is not null
         or d.evidence_item_id is not null or d.description like '[CADRAGE:%')
    and not exists (select 1 from public.documents n where n.carried_from_document_id = d.id)
  order by d.valid_until asc nulls last, d.created_at desc
  limit 500;
end;
$$;

comment on function public.get_entity_evidence(uuid) is
  'L4 : preuves des missions de l''organisation de l''appelant sur une entité (dernière copie de chaque preuve), avec validité.';

revoke all on function public.get_entity_evidence(uuid) from public, anon;
grant execute on function public.get_entity_evidence(uuid) to authenticated;
