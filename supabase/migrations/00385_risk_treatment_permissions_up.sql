-- Migration 00385 : suite de 00384 pour les tables de risque créées après la version de production
-- (causes et conséquences, plan de traitement, revues, acceptations). Lecture inchangée.
do $$
declare
  r record;
  c_org constant text := 'organization_id = public.get_my_organization_id() and not public.is_client_role()';
  c_manage constant text := 'public.has_cabinet_permission(''can_manage_risks'')';
  c_accept constant text := 'public.has_cabinet_permission(''can_accept_risk'')';
begin
  for r in select * from (values ('risk_scenario_nodes', 'rsn_org'), ('risk_treatment_actions', 'rta_org')) as t(tbl, old_policy) loop
    execute format('drop policy if exists %I on public.%I', r.old_policy, r.tbl);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', r.tbl || '_select', r.tbl, c_org);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s and %s)', r.tbl || '_insert', r.tbl, c_org, c_manage);
    execute format('create policy %I on public.%I for update to authenticated using (%s and %s) with check (%s and %s)', r.tbl || '_update', r.tbl, c_org, c_manage, c_org, c_manage);
    execute format('create policy %I on public.%I for delete to authenticated using (%s and %s)', r.tbl || '_delete', r.tbl, c_org, c_manage);
  end loop;

  -- Revues : ajout seulement.
  drop policy if exists "rr_org" on public.risk_reviews;
  execute format('create policy "risk_reviews_select" on public.risk_reviews for select to authenticated using (%s)', c_org);
  execute format('create policy "risk_reviews_insert" on public.risk_reviews for insert to authenticated with check (%s and %s)', c_org, c_manage);

  -- Acceptations : ajout et révocation, plus de suppression (sinon le risque redeviendrait supprimable).
  drop policy if exists "ra_write" on public.risk_acceptances;
  execute format('create policy "ra_insert" on public.risk_acceptances for insert to authenticated with check (%s and %s)', c_org, c_accept);
  execute format('create policy "ra_update" on public.risk_acceptances for update to authenticated using (%s and %s) with check (%s and %s)', c_org, c_accept, c_org, c_accept);
end $$;

-- L'auteur d'une revue est la personne connectée. SECURITY INVOKER obligatoire (voir 00384).
create or replace function public.guard_risk_review_writes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.reviewed_by := public.get_my_user_id();
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.guard_risk_review_writes() from public, anon, authenticated;

drop trigger if exists trg_guard_risk_reviews_writes on public.risk_reviews;
create trigger trg_guard_risk_reviews_writes
  before insert on public.risk_reviews
  for each row execute function public.guard_risk_review_writes();

-- Révoquer une acceptation rouvre le risque, même sans can_manage_risks.
create or replace function public.reopen_risk_on_revocation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.risk_scenarios set lifecycle_status = 'reopened', updated_at = now()
    where id = new.risk_scenario_id and lifecycle_status = 'residual_accepted';
  return new;
end;
$$;
revoke all on function public.reopen_risk_on_revocation() from public, anon, authenticated;

drop trigger if exists trg_reopen_risk_on_revocation on public.risk_acceptances;
create trigger trg_reopen_risk_on_revocation
  after update on public.risk_acceptances
  for each row when (new.status = 'revoked' and old.status = 'active')
  execute function public.reopen_risk_on_revocation();
