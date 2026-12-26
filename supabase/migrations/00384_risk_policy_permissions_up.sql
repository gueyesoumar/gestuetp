-- Migration 00384 : permissions sur les risques et les politiques
--
-- Tout membre du cabinet, même sans rôle, pouvait modifier, supprimer ou approuver risques et politiques.
--   can_manage_risks     : créer, modifier, supprimer les risques, actifs et liens
--   can_manage_policies  : rédiger, publier une politique approuvée, retirer
--   can_approve_policies : approuver une politique et attester son application
-- La lecture ne change pas. Les tables de risque absentes de certains environnements (revues, plan de
-- traitement, acceptations) sont traitées par 00385.

-- 1. Permissions : rédaction à tous les rôles existants, approbation aux rôles de direction.
update public.platform_roles
set permissions = coalesce(permissions, '{}'::jsonb) || '{"can_manage_risks": true, "can_manage_policies": true}'::jsonb;
update public.platform_roles
set permissions = permissions || '{"can_approve_policies": true}'::jsonb
where coalesce((permissions->>'can_manage_roles')::boolean, false);

-- 2. Lecture pour tous les membres, écriture selon la permission.
do $$
declare
  r record;
  c_org constant text := 'organization_id = public.get_my_organization_id() and not public.is_client_role()';
begin
  for r in select * from (values
    ('business_values',      'bv_org',  'public.has_cabinet_permission(''can_manage_risks'')'),
    ('risk_assets',          'ra_org',  'public.has_cabinet_permission(''can_manage_risks'')'),
    ('risk_scenarios',       'rs_org',  'public.has_cabinet_permission(''can_manage_risks'')'),
    ('risk_control_links',   'rcl_org', 'public.has_cabinet_permission(''can_manage_risks'')'),
    ('incident_risk_links',  'irl_org', 'public.has_cabinet_permission(''can_manage_risks'')'),
    ('policy_control_links', 'pcl_org', 'public.has_cabinet_permission(''can_manage_policies'')'),
    ('policy_risk_links',    'prl_org', '(public.has_cabinet_permission(''can_manage_risks'') or public.has_cabinet_permission(''can_manage_policies''))')
  ) as t(tbl, old_policy, perm) loop
    execute format('drop policy if exists %I on public.%I', r.old_policy, r.tbl);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', r.tbl || '_select', r.tbl, c_org);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s and %s)', r.tbl || '_insert', r.tbl, c_org, r.perm);
    execute format('create policy %I on public.%I for update to authenticated using (%s and %s) with check (%s and %s)', r.tbl || '_update', r.tbl, c_org, r.perm, c_org, r.perm);
    execute format('create policy %I on public.%I for delete to authenticated using (%s and %s)', r.tbl || '_delete', r.tbl, c_org, r.perm);
  end loop;

  -- Politiques et versions : l'approbateur met à jour aussi, le trigger limite ce qu'il change.
  for r in select * from (values ('policies', 'pol_org'), ('policy_versions', 'pv_org')) as t(tbl, old_policy) loop
    execute format('drop policy if exists %I on public.%I', r.old_policy, r.tbl);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', r.tbl || '_select', r.tbl, c_org);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s and public.has_cabinet_permission(''can_manage_policies''))', r.tbl || '_insert', r.tbl, c_org);
    execute format('create policy %I on public.%I for update to authenticated using (%s and (public.has_cabinet_permission(''can_manage_policies'') or public.has_cabinet_permission(''can_approve_policies''))) with check (%s)', r.tbl || '_update', r.tbl, c_org, c_org);
    execute format('create policy %I on public.%I for delete to authenticated using (%s and public.has_cabinet_permission(''can_manage_policies''))', r.tbl || '_delete', r.tbl, c_org);
  end loop;

  -- Attestations d'application : ajout seulement, l'historique ne se réécrit pas.
  drop policy if exists "pea_org" on public.policy_effectiveness_attestations;
  execute format('create policy "policy_effectiveness_attestations_select" on public.policy_effectiveness_attestations for select to authenticated using (%s)', c_org);
  execute format('create policy "policy_effectiveness_attestations_insert" on public.policy_effectiveness_attestations for insert to authenticated with check (%s and public.has_cabinet_permission(''can_approve_policies''))', c_org);
end $$;

-- 3. Approbation des politiques.
-- Quelqu'un d'autre peut-il approuver dans mon organisation ? Si oui, l'auteur ne s'approuve pas lui-même.
create or replace function public.other_policy_approver_exists()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users u
    join public.user_platform_roles upr on upr.user_id = u.id
    join public.platform_roles pr on pr.id = upr.platform_role_id
    where u.organization_id = public.get_my_organization_id()
      and u.id is distinct from public.get_my_user_id()
      and u.is_active
      and u.role::text <> 'client'
      and coalesce((pr.permissions->>'can_approve_policies')::boolean, false)
  );
$$;
revoke all on function public.other_policy_approver_exists() from public, anon;
grant execute on function public.other_policy_approver_exists() to authenticated, service_role;

-- SECURITY INVOKER obligatoire : en SECURITY DEFINER, current_user serait le propriétaire et la garde sauterait.
create or replace function public.guard_policy_writes()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  c_approver_cols constant text[] := array['status', 'approved_at', 'published_at', 'retired_at', 'next_review_at', 'current_version_id', 'updated_at'];
  v_me uuid;
  v_manage boolean;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  v_me := public.get_my_user_id();

  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'in_review') then
      raise exception 'Une politique commence en brouillon ou en relecture.' using errcode = 'P0001';
    end if;
    new.created_by := v_me;
    new.approved_at := null; new.published_at := null; new.retired_at := null;
    return new;
  end if;

  v_manage := public.has_cabinet_permission('can_manage_policies');
  if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'Modification réservée au serveur' using errcode = '42501';
  end if;
  if not v_manage and (
    (to_jsonb(new) - c_approver_cols) is distinct from (to_jsonb(old) - c_approver_cols)
    or new.current_version_id is distinct from old.current_version_id) then
    raise exception 'Permission de rédaction requise' using errcode = '42501';
  end if;
  if new.current_version_id is distinct from old.current_version_id and old.status in ('approved', 'published') then
    raise exception 'Passez la politique en révision avant de changer sa version.' using errcode = 'P0001';
  end if;

  -- Les dates suivent le statut, elles ne se saisissent pas.
  new.approved_at := old.approved_at; new.published_at := old.published_at; new.retired_at := old.retired_at;
  if new.status is not distinct from old.status then return new; end if;

  if new.status = 'approved' then
    if not public.has_cabinet_permission('can_approve_policies') then
      raise exception 'Permission d''approbation requise' using errcode = '42501';
    end if;
    if new.current_version_id is null then
      select v.id into new.current_version_id from public.policy_versions v
        where v.policy_id = new.id order by v.created_at desc limit 1;
    end if;
    if (new.created_by = v_me or exists (
          select 1 from public.policy_versions v where v.id = new.current_version_id and v.created_by = v_me))
       and public.other_policy_approver_exists() then
      raise exception 'Une autre personne habilitée doit approuver cette politique.' using errcode = 'P0001';
    end if;
    new.approved_at := now();
    -- Scelle le texte approuvé : guard_policy_version_writes n'accepte ce scellement que d'ici.
    update public.policy_versions set approved_by = v_me, approved_at = now()
      where id = new.current_version_id and approved_at is null;
  elsif new.status = 'published' then
    if old.status <> 'approved' then
      raise exception 'Une politique doit être approuvée avant d''être publiée.' using errcode = 'P0001';
    end if;
    new.published_at := now();
  else
    if not v_manage then raise exception 'Permission de rédaction requise' using errcode = '42501'; end if;
    if new.status = 'retired' then new.retired_at := now(); end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_policy_writes() from public, anon, authenticated;

drop trigger if exists trg_guard_policies_writes on public.policies;
create trigger trg_guard_policies_writes
  before insert or update on public.policies
  for each row execute function public.guard_policy_writes();

create or replace function public.guard_policy_version_writes()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  c_seal constant text[] := array['approved_by', 'approved_at'];
begin
  if current_user not in ('authenticated', 'anon') then return coalesce(new, old); end if;

  if tg_op = 'DELETE' then
    if old.approved_at is not null then
      raise exception 'Une version approuvée ne peut plus être supprimée.' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if not exists (select 1 from public.policies p where p.id = new.policy_id and p.organization_id = new.organization_id) then
      raise exception 'Politique introuvable' using errcode = '42501';
    end if;
    new.created_by := public.get_my_user_id();
    new.approved_by := null; new.approved_at := null;
    return new;
  end if;

  -- Scellement : seulement depuis guard_policy_writes (profondeur 2), et rien d'autre ne change.
  if pg_trigger_depth() > 1 and (to_jsonb(new) - c_seal) = (to_jsonb(old) - c_seal) then return new; end if;

  if old.approved_at is not null then
    raise exception 'Une version approuvée ne peut plus être modifiée.' using errcode = 'P0001';
  end if;
  if new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at
     or new.policy_id is distinct from old.policy_id or new.organization_id is distinct from old.organization_id
     or not public.has_cabinet_permission('can_manage_policies') then
    raise exception 'Modification non autorisée' using errcode = '42501';
  end if;
  -- Le dernier rédacteur devient l'auteur : il ne pourra pas approuver son propre texte.
  new.created_by := public.get_my_user_id();
  return new;
end;
$$;
revoke all on function public.guard_policy_version_writes() from public, anon, authenticated;

drop trigger if exists trg_guard_policy_versions_writes on public.policy_versions;
create trigger trg_guard_policy_versions_writes
  before insert or update or delete on public.policy_versions
  for each row execute function public.guard_policy_version_writes();

create or replace function public.guard_policy_attestation_writes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if not exists (select 1 from public.policies p where p.id = new.policy_id and p.organization_id = new.organization_id) then
    raise exception 'Politique introuvable' using errcode = '42501';
  end if;
  new.attested_by := public.get_my_user_id();
  new.attested_at := now();
  return new;
end;
$$;
revoke all on function public.guard_policy_attestation_writes() from public, anon, authenticated;

drop trigger if exists trg_guard_policy_attestations_writes on public.policy_effectiveness_attestations;
create trigger trg_guard_policy_attestations_writes
  before insert on public.policy_effectiveness_attestations
  for each row execute function public.guard_policy_attestation_writes();

-- 4. Piste d'audit : cycle de vie des politiques, et trace explicite d'une auto-approbation.
drop trigger if exists trg_activity_policies on public.policies;
create trigger trg_activity_policies
  after insert or update or delete on public.policies
  for each row execute function public.log_activity_change('policy');

-- Pas de capture d'erreur : sans trace, pas d'auto-approbation.
create or replace function public.log_policy_self_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := public.get_my_user_id();
  v_label text;
begin
  if v_me is null or not (new.created_by is not distinct from v_me or exists (
       select 1 from public.policy_versions v where v.id = new.current_version_id and v.created_by = v_me)) then
    return new;
  end if;
  select nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), '') into v_label
    from public.users where id = v_me;
  insert into public.activity_log (organization_id, actor_user_id, actor_label, action, target_type, target_id, target_label, summary, metadata, source)
  values (new.organization_id, v_me, v_label, 'policy.self_approved', 'policy', new.id, new.title,
    'Politique approuvée par son auteur, seule personne habilitée : « ' || new.title || ' »', '{}'::jsonb, 'trigger');
  return new;
end;
$$;
revoke all on function public.log_policy_self_approval() from public, anon, authenticated;

drop trigger if exists trg_log_policy_self_approval on public.policies;
create trigger trg_log_policy_self_approval
  after update on public.policies
  for each row when (new.status = 'approved' and old.status is distinct from 'approved')
  execute function public.log_policy_self_approval();

-- 5. Un risque accepté ou revu ne se supprime plus depuis l'application : son historique partirait avec lui.
create or replace function public.guard_risk_scenario_delete()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_table text;
  v_found boolean;
begin
  if current_user not in ('authenticated', 'anon') then return old; end if;
  -- Ces tables n'existent pas encore dans tous les environnements.
  foreach v_table in array array['risk_acceptances', 'risk_reviews'] loop
    if to_regclass('public.' || v_table) is not null then
      execute format('select exists (select 1 from public.%I where risk_scenario_id = $1)', v_table) into v_found using old.id;
      if v_found then
        raise exception 'Ce risque a déjà été accepté ou revu : clôturez-le par une revue pour garder son historique.' using errcode = 'P0001';
      end if;
    end if;
  end loop;
  return old;
end;
$$;
revoke all on function public.guard_risk_scenario_delete() from public, anon, authenticated;

drop trigger if exists trg_guard_risk_scenarios_delete on public.risk_scenarios;
create trigger trg_guard_risk_scenarios_delete
  before delete on public.risk_scenarios
  for each row execute function public.guard_risk_scenario_delete();

-- 6. Fichiers : dépôt par un rédacteur ou un approbateur (preuve d'attestation) ; ni une version
-- approuvée ni une preuve d'attestation ne s'efface.
drop policy if exists "pold_insert_org" on storage.objects;
create policy "pold_insert_org" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'policy-documents'
    and (storage.foldername(name))[1] = public.get_my_organization_id()::text
    and not public.is_client_role()
    and (public.has_cabinet_permission('can_manage_policies') or public.has_cabinet_permission('can_approve_policies'))
  );
drop policy if exists "pold_delete_org" on storage.objects;
create policy "pold_delete_org" on storage.objects for delete to authenticated
  using (
    bucket_id = 'policy-documents'
    and (storage.foldername(name))[1] = public.get_my_organization_id()::text
    and not public.is_client_role()
    and public.has_cabinet_permission('can_manage_policies')
    and not exists (select 1 from public.policy_versions v where v.file_path = objects.name and v.approved_at is not null)
    and not exists (select 1 from public.policy_effectiveness_attestations a where a.evidence_path = objects.name)
  );
