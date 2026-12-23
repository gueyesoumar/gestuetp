-- Rollback 00384 : rouvre l'écriture des risques et des politiques à tous les membres.
drop trigger if exists trg_guard_risk_scenarios_delete on public.risk_scenarios;
drop trigger if exists trg_log_policy_self_approval on public.policies;
drop trigger if exists trg_activity_policies on public.policies;
drop trigger if exists trg_guard_policies_writes on public.policies;
drop trigger if exists trg_guard_policy_versions_writes on public.policy_versions;
drop trigger if exists trg_guard_policy_attestations_writes on public.policy_effectiveness_attestations;
drop function if exists public.guard_risk_scenario_delete();
drop function if exists public.log_policy_self_approval();
drop function if exists public.guard_policy_writes();
drop function if exists public.guard_policy_version_writes();
drop function if exists public.guard_policy_attestation_writes();
drop function if exists public.other_policy_approver_exists();

do $$
declare
  r record;
  v_op text;
  c_org constant text := 'organization_id = public.get_my_organization_id() and not public.is_client_role()';
begin
  for r in select * from (values
    ('business_values', 'bv_org'), ('risk_assets', 'ra_org'), ('risk_scenarios', 'rs_org'),
    ('risk_control_links', 'rcl_org'), ('incident_risk_links', 'irl_org'), ('policies', 'pol_org'),
    ('policy_versions', 'pv_org'), ('policy_control_links', 'pcl_org'), ('policy_risk_links', 'prl_org'),
    ('policy_effectiveness_attestations', 'pea_org')
  ) as t(tbl, old_policy) loop
    foreach v_op in array array['select', 'insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on public.%I', r.tbl || '_' || v_op, r.tbl);
    end loop;
    execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s)', r.old_policy, r.tbl, c_org, c_org);
  end loop;
end $$;

drop policy if exists "pold_insert_org" on storage.objects;
create policy "pold_insert_org" on storage.objects for insert to authenticated
  with check (bucket_id = 'policy-documents'
    and (storage.foldername(name))[1] = public.get_my_organization_id()::text and not public.is_client_role());
drop policy if exists "pold_delete_org" on storage.objects;
create policy "pold_delete_org" on storage.objects for delete to authenticated
  using (bucket_id = 'policy-documents'
    and (storage.foldername(name))[1] = public.get_my_organization_id()::text and not public.is_client_role());

update public.platform_roles
set permissions = permissions - 'can_manage_risks' - 'can_manage_policies' - 'can_approve_policies';
