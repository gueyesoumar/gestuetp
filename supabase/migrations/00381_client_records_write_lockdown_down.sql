-- Migration 00381 : rollback. ATTENTION : rouvre les failles décrites dans le script up
-- (rattachement d'une organisation tierce, accès à ses contacts et à ses risques).

drop trigger if exists trg_guard_client_portal_contacts_writes on public.client_portal_contacts;
drop trigger if exists trg_guard_cabinet_clients_writes on public.cabinet_clients;
drop function if exists public.guard_server_only_writes();

create policy "cabinet_clients_insert_can_manage"
  on public.cabinet_clients for insert to authenticated
  with check (cabinet_id = public.get_my_organization_id() and public.has_cabinet_permission('can_manage_clients'));
create policy "cabinet_clients_update_can_manage"
  on public.cabinet_clients for update to authenticated
  using (cabinet_id = public.get_my_organization_id() and public.has_cabinet_permission('can_manage_clients'))
  with check (cabinet_id = public.get_my_organization_id() and public.has_cabinet_permission('can_manage_clients'));
create policy "cabinet_clients_delete_can_manage"
  on public.cabinet_clients for delete to authenticated
  using (cabinet_id = public.get_my_organization_id() and public.has_cabinet_permission('can_manage_clients'));

create policy "cpc_insert_cabinet" on public.client_portal_contacts for insert to authenticated
  with check (client_org_id in (select public.get_my_client_org_ids()));
create policy "cpc_update_cabinet" on public.client_portal_contacts for update to authenticated
  using (client_org_id in (select public.get_my_client_org_ids()));
create policy "cpc_delete_cabinet" on public.client_portal_contacts for delete to authenticated
  using (client_org_id in (select public.get_my_client_org_ids()));

grant insert, update, delete on public.cabinet_clients to authenticated;
grant insert, update, delete on public.client_portal_contacts to authenticated;
