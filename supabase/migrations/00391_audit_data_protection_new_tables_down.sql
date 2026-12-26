-- Retour arrière de 00391 : revient à l'état laissé par 00390 sur une base sans ces tables.
do $$
declare t text;
begin
  foreach t in array array['risk_reviews', 'risk_acceptances', 'risk_treatment_actions', 'risk_scenario_nodes'] loop
    execute format('drop trigger if exists trg_a_guard_risk_org on public.%I', t);
  end loop;
end $$;

create or replace function public.can_delete_document_object(object_name text)
returns boolean
language sql
stable
set search_path = public
as $$
  select (storage.foldername(object_name))[1] = 'missions'
    and public.can_delete_mission_evidence((storage.foldername(object_name))[2]);
$$;
drop function if exists public.can_delete_vendor_evidence_file(text);

drop policy if exists "documents_open_mission_update" on public.documents;
revoke update (evidence_item_id) on public.documents from authenticated;
grant update on public.documents to anon, authenticated;
