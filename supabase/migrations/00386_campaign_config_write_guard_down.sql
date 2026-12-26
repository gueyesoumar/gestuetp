drop trigger if exists trg_guard_organizations_writes on public.organizations;
drop function if exists public.guard_organization_writes();
drop trigger if exists trg_guard_tenant_configs_writes on public.tenant_configs;
drop trigger if exists trg_guard_audit_campaigns_writes on public.audit_campaigns;

grant insert, update, delete on public.audit_campaigns, public.tenant_configs to anon, authenticated;

create policy "campaigns_update_owner" on public.audit_campaigns for update to authenticated
  using (organization_id = public.get_my_organization_id())
  with check (organization_id = public.get_my_organization_id());
create policy "tenant_configs_update_members" on public.tenant_configs for update to authenticated
  using (organization_id = public.get_my_organization_id())
  with check (organization_id = public.get_my_organization_id());
