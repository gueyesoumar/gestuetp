-- Retour arrière de 00390. ATTENTION : rouvre l'écriture sur le risque d'une autre organisation et la
-- suppression des preuves par toute personne pouvant les lire.
do $$
declare t text;
begin
  foreach t in array array['risk_control_links', 'incident_risk_links', 'policy_risk_links', 'risk_reviews',
    'risk_acceptances', 'risk_treatment_actions', 'risk_scenario_nodes'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_a_guard_risk_org on public.%I', t);
    end if;
  end loop;
end $$;
drop function if exists public.guard_risk_scenario_org();

drop policy if exists "documents_delete_scoped" on storage.objects;
create policy "documents_delete_scoped" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.can_access_document_object(name));
drop policy if exists "documents_update_scoped" on storage.objects;
create policy "documents_update_scoped" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and public.can_access_document_object(name))
  with check (bucket_id = 'documents' and public.can_access_document_object(name));

drop policy if exists "documents_delete_team" on public.documents;
create policy "documents_delete_team" on public.documents for delete to authenticated
  using (exists (
    select 1 from public.mission_members mm join public.users u on u.id = mm.user_id
    where mm.mission_id = documents.mission_id and u.auth_id = auth.uid()
  ));
drop policy if exists "documents_delete_client" on public.documents;
create policy "documents_delete_client" on public.documents for delete to authenticated
  using (exists (
    select 1 from public.missions m join public.users u on u.organization_id = m.client_id
    where m.id = documents.mission_id and u.auth_id = auth.uid() and u.is_active = true
  ));

drop policy if exists "documents_open_mission_insert" on public.documents;
drop policy if exists "documents_open_mission_upload" on storage.objects;
drop function if exists public.can_add_mission_evidence(text);
drop function if exists public.can_delete_document_object(text);
drop function if exists public.can_delete_mission_evidence(text);
