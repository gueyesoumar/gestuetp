-- Migration 00391 : suite de 00390 pour les tables créées après la version de production (revues,
-- acceptations, plan de traitement, causes et conséquences, preuves des fournisseurs).
-- À appliquer après elles : 00390 ignore les tables absentes et ne sera pas rejouée.
do $$
declare t text;
begin
  foreach t in array array['risk_reviews', 'risk_acceptances', 'risk_treatment_actions', 'risk_scenario_nodes'] loop
    execute format('drop trigger if exists trg_a_guard_risk_org on public.%I', t);
    execute format('create trigger trg_a_guard_risk_org before insert or update of risk_scenario_id, organization_id
      on public.%I for each row execute function public.guard_risk_scenario_org()', t);
  end loop;
end $$;

-- Preuves d'un fournisseur : par lui pendant son auto-évaluation, ou par le régulateur gestionnaire,
-- comme delete_vendor_evidence (00345). Les preuves d'une directive ne se suppriment pas.
create or replace function public.can_delete_vendor_evidence_file(p_assessment_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_access_vendor_evidence_file(p_assessment_id)
    and (not public.is_client_role() or exists (
      select 1 from public.vendor_assessment a where a.id::text = p_assessment_id and a.status = 'self_assessment'
    ));
$$;
revoke all on function public.can_delete_vendor_evidence_file(text) from public, anon;
grant execute on function public.can_delete_vendor_evidence_file(text) to authenticated;

create or replace function public.can_delete_document_object(object_name text)
returns boolean
language sql
stable
set search_path = public
as $$
  select case (storage.foldername(object_name))[1]
    when 'missions' then public.can_delete_mission_evidence((storage.foldername(object_name))[2])
    when 'vendor-assessments' then public.can_delete_vendor_evidence_file((storage.foldername(object_name))[2])
    else false
  end;
$$;

-- L'équipe ne modifie d'un document que son rattachement à une preuve attendue (00294). Changer
-- file_path ou mission_id reviendrait à remplacer la preuve.
revoke update on public.documents from anon, authenticated;
grant update (evidence_item_id) on public.documents to authenticated;
drop policy if exists "documents_open_mission_update" on public.documents;
create policy "documents_open_mission_update" on public.documents as restrictive for update to authenticated
  using (public.can_add_mission_evidence(mission_id::text));
