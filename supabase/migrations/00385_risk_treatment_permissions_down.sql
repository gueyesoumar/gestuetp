-- Rollback 00385
drop trigger if exists trg_reopen_risk_on_revocation on public.risk_acceptances;
drop trigger if exists trg_guard_risk_reviews_writes on public.risk_reviews;
drop function if exists public.reopen_risk_on_revocation();
drop function if exists public.guard_risk_review_writes();

do $$
declare
  r record;
  v_op text;
  c_org constant text := 'organization_id = public.get_my_organization_id() and not public.is_client_role()';
begin
  for r in select * from (values
    ('risk_scenario_nodes', 'rsn_org'), ('risk_treatment_actions', 'rta_org'), ('risk_reviews', 'rr_org')
  ) as t(tbl, old_policy) loop
    foreach v_op in array array['select', 'insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on public.%I', r.tbl || '_' || v_op, r.tbl);
    end loop;
    execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s)', r.old_policy, r.tbl, c_org, c_org);
  end loop;
end $$;

drop policy if exists "ra_insert" on public.risk_acceptances;
drop policy if exists "ra_update" on public.risk_acceptances;
create policy "ra_write" on public.risk_acceptances for all to authenticated
  using (organization_id = public.get_my_organization_id() and not public.is_client_role() and public.has_cabinet_permission('can_accept_risk'))
  with check (organization_id = public.get_my_organization_id() and not public.is_client_role() and public.has_cabinet_permission('can_accept_risk'));
