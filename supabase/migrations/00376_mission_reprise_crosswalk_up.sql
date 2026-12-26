-- Migration 00376 : reprise via les correspondances inter-référentiels (L2)
--
-- Une mission sur le référentiel B peut reprendre une mission clôturée de la même
-- organisation, sur la même entité, portant sur un AUTRE référentiel A, grâce aux
-- correspondances control_mappings (densifiées en 00374). Une mission ne reprend
-- toujours qu'UNE mission source (missions.review_of_mission_id + reprise_mode).
--
-- Règles (décision D1) : seules les correspondances « equivalent » et « partial » servent ;
-- « related » est trop lâche. Équivalent = cotation proposée, à confirmer. Partiel =
-- simple indication, la cotation est à établir. Rien n'est jamais repris d'office.
--
-- Corrige aussi une limite de L1 : l'évaluation précédente était lue sous les RLS de
-- control_assessments, invisibles pour un membre de la nouvelle mission qui n'était pas
-- dans l'ancienne. Elle est désormais servie par get_reprise_baseline (SECURITY DEFINER,
-- réservée aux membres de la nouvelle mission).

-- ---------------------------------------------------------------------------
-- 1. Candidats : même référentiel (L1) + autres référentiels reliés (L2)
-- ---------------------------------------------------------------------------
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
    r.rated, r.evidence, r.linked,
    r.closed_at >= now() - make_interval(months => coalesce(v_max, 12))
  from ranked r
  join public.frameworks f on f.id = r.framework_id
  left join public.users u on u.id = r.lead_auditor_id
  where r.rn <= 5
  order by r.framework_id = p_framework_id desc, r.linked desc, r.closed_at desc;
end;
$$;

comment on function public.get_reprise_candidates(uuid, uuid) is
  'Missions clôturées de l''organisation de l''appelant sur la même entité : même référentiel (L1) ou autre référentiel relié par control_mappings equivalent/partial (L2). linked_count = contrôles du référentiel cible couverts. eligible = dans l''ancienneté maximale.';

revoke all on function public.get_reprise_candidates(uuid, uuid) from public, anon;
grant execute on function public.get_reprise_candidates(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Mission reprise d'une mission (bandeau)
-- ---------------------------------------------------------------------------
create or replace function public.get_reprise_source(p_mission_id uuid)
returns table (
  mission_id uuid,
  name text,
  framework_name text,
  same_framework boolean,
  closed_at timestamptz,
  reprise_mode text
)
language sql
stable
security definer
set search_path = public
as $$
  select src.id, src.name, f.name, src.framework_id = m.framework_id, src.closed_at, m.reprise_mode
  from public.missions m
  join public.missions src on src.id = m.review_of_mission_id and src.cabinet_id = m.cabinet_id
  join public.frameworks f on f.id = src.framework_id
  where m.id = p_mission_id
    and p_mission_id in (select public.get_my_mission_ids());
$$;

comment on function public.get_reprise_source(uuid) is
  'Mission source reprise par p_mission_id (L1/L2), pour les membres de p_mission_id uniquement.';

revoke all on function public.get_reprise_source(uuid) from public, anon;
grant execute on function public.get_reprise_source(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Évaluations précédentes reliées à un contrôle de la mission
-- ---------------------------------------------------------------------------
-- Même référentiel : l'évaluation du même contrôle (relationship = 'same').
-- Autre référentiel : les évaluations des contrôles reliés (equivalent / partial).
-- Rien en mode « preuves seulement ». Réservé aux membres de la mission.
create or replace function public.get_reprise_baseline(p_mission_id uuid, p_control_id uuid)
returns table (
  source_control_id uuid,
  source_control_code text,
  source_control_name text,
  relationship text,
  conformity_level text,
  observations text,
  findings jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  with mission as (
    select m.review_of_mission_id as src_id
    from public.missions m
    join public.missions src on src.id = m.review_of_mission_id and src.cabinet_id = m.cabinet_id
    where m.id = p_mission_id
      and coalesce(m.reprise_mode, 'full') = 'full'
      and p_mission_id in (select public.get_my_mission_ids())
  ),
  links as (
    select p_control_id as control_id, 'same'::text as relationship
    union
    select case when cm.source_control_id = p_control_id then cm.target_control_id else cm.source_control_id end,
           cm.relationship
    from public.control_mappings cm
    where cm.relationship in ('equivalent', 'partial')
      and (cm.source_control_id = p_control_id or cm.target_control_id = p_control_id)
  ),
  evals as (
    select distinct on (ca.control_id) ca.id, ca.control_id, ca.conformity_level, ca.observations, l.relationship
    from mission ms
    join public.control_assessments ca on ca.mission_id = ms.src_id
    join links l on l.control_id = ca.control_id
    order by ca.control_id, (ca.conformity_level is null), ca.updated_at desc
  )
  select e.control_id, c.code, c.name, e.relationship, e.conformity_level, e.observations,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'classification', af.classification, 'description', af.description, 'risk', af.risk,
        'recommendation', af.recommendation, 'priority', af.priority) order by af.ord)
      from public.assessment_findings af where af.assessment_id = e.id
    ), '[]'::jsonb)
  from evals e
  join public.controls c on c.id = e.control_id
  order by case e.relationship when 'same' then 0 when 'equivalent' then 1 else 2 end, c.code;
$$;

comment on function public.get_reprise_baseline(uuid, uuid) is
  'Évaluations de la mission reprise reliées à un contrôle (même contrôle, ou correspondance equivalent/partial), pour les membres de la mission uniquement (L1/L2).';

revoke all on function public.get_reprise_baseline(uuid, uuid) from public, anon;
grant execute on function public.get_reprise_baseline(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Avancement de la reprise
-- ---------------------------------------------------------------------------
-- Seuls comptent les contrôles qui ont une évaluation précédente à confirmer, c'est-à-dire
-- ceux pour lesquels get_reprise_baseline renvoie quelque chose : les autres n'ont rien
-- à trancher. Fonction interne (non exposée), partagée avec get_entity_compliance (00378).
create or replace function public.reprise_decisions(p_mission_id uuid)
returns table (control_id uuid, review_delta text)
language sql
stable
security definer
set search_path = public
as $$
  select ca.control_id, ca.review_delta
  from public.missions m
  join public.missions src on src.id = m.review_of_mission_id and src.cabinet_id = m.cabinet_id
  join public.control_assessments ca on ca.mission_id = m.id
  where m.id = p_mission_id
    and coalesce(m.reprise_mode, 'full') = 'full'
    and (
      exists (
        select 1 from public.control_assessments prev
        where prev.mission_id = src.id and prev.control_id = ca.control_id)
      or exists (
        select 1 from public.control_mappings cm
        join public.control_assessments prev
          on prev.mission_id = src.id and prev.control_id = cm.target_control_id
        where cm.source_control_id = ca.control_id and cm.relationship in ('equivalent', 'partial'))
      or exists (
        select 1 from public.control_mappings cm
        join public.control_assessments prev
          on prev.mission_id = src.id and prev.control_id = cm.source_control_id
        where cm.target_control_id = ca.control_id and cm.relationship in ('equivalent', 'partial'))
    );
$$;

comment on function public.reprise_decisions(uuid) is
  'Interne : contrôles de la mission ayant une évaluation précédente à confirmer, avec la décision prise. Sans contrôle d''accès : ne jamais exposer.';

revoke all on function public.reprise_decisions(uuid) from public, anon, authenticated;

create or replace function public.get_reprise_progress(p_mission_id uuid)
returns table (unchanged integer, modified integer, pending integer)
language sql
stable
security definer
set search_path = public
as $$
  select
    count(*) filter (where d.review_delta = 'unchanged')::integer,
    count(*) filter (where d.review_delta = 'modified')::integer,
    count(*) filter (where d.review_delta is null)::integer
  from public.reprise_decisions(p_mission_id) d
  where p_mission_id in (select public.get_my_mission_ids());
$$;

comment on function public.get_reprise_progress(uuid) is
  'Avancement de la reprise (décomptes seulement), pour les membres de la mission uniquement.';

revoke all on function public.get_reprise_progress(uuid) from public, anon;
grant execute on function public.get_reprise_progress(uuid) to authenticated;

-- create-mission (service_role) lit les correspondances via la RPC de 00374.
grant execute on function public.get_control_mappings_among(uuid[]) to service_role;
