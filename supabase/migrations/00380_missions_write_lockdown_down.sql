-- Migration 00380 : rollback. ATTENTION : rouvre les failles décrites dans le script up
-- (lecture entre organisations, élévation de droits, suppression de missions).

create policy "campaigns_insert_owner"
  on public.audit_campaigns for insert
  to authenticated
  with check (organization_id = public.get_my_organization_id());

create policy "campaigns_delete_owner"
  on public.audit_campaigns for delete
  to authenticated
  using (organization_id = public.get_my_organization_id());

drop trigger if exists trg_guard_missions_client_writes on public.missions;
drop function if exists public.guard_missions_client_writes();

drop policy if exists "missions_update_managers" on public.missions;

create policy "missions_update_lead_associate"
  on public.missions for update
  to authenticated
  using (lead_auditor_id = public.get_my_user_id() or associate_id = public.get_my_user_id())
  with check (lead_auditor_id = public.get_my_user_id() or associate_id = public.get_my_user_id());

create policy "missions_insert_cabinet"
  on public.missions for insert
  to authenticated
  with check (cabinet_id = public.get_my_organization_id());

create policy "missions_update_cabinet"
  on public.missions for update
  to authenticated
  using (cabinet_id = public.get_my_organization_id())
  with check (cabinet_id = public.get_my_organization_id());

grant insert, update, delete on public.missions to authenticated;
