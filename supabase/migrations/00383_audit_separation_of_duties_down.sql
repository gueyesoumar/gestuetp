-- Migration 00383 : rollback. ATTENTION : rouvre les failles décrites dans le script up
-- (approbation de son propre contrôle, validations et accès portail par tout membre de la mission).

drop trigger if exists trg_guard_control_assessments_writes on public.control_assessments;
drop function if exists public.guard_control_assessment_writes();
drop trigger if exists trg_guard_assessment_validations_writes on public.assessment_validations;

create policy "ca_update_lead_associate" on public.control_assessments for update to authenticated
  using (exists (select 1 from public.missions m join public.users u on u.auth_id = auth.uid()
    where m.id = control_assessments.mission_id and (m.lead_auditor_id = u.id or m.associate_id = u.id)))
  with check (exists (select 1 from public.missions m join public.users u on u.auth_id = auth.uid()
    where m.id = control_assessments.mission_id and (m.lead_auditor_id = u.id or m.associate_id = u.id)));
grant insert, update, delete on public.control_assessments to authenticated;

create policy "av_insert_mission_team" on public.assessment_validations for insert to authenticated
  with check (validated_by = public.get_my_user_id() and exists (
    select 1 from public.control_assessments ca join public.mission_members mm on mm.mission_id = ca.mission_id
    where ca.id = assessment_validations.assessment_id and mm.user_id = public.get_my_user_id()));
create policy "cp_validations_insert" on public.assessment_validations for insert to authenticated
  with check (public.is_client_role() and assessment_id in (
    select ca.id from public.control_assessments ca where ca.mission_id in (
      select cma.mission_id from public.client_mission_access cma
        join public.client_portal_contacts cpc on cpc.id = cma.contact_id
      where cpc.user_id = public.get_my_user_id() and cma.permission = 'approver')));
grant insert, update, delete on public.assessment_validations to authenticated;

drop policy if exists "cma_update_team" on public.client_mission_access;
create policy "cma_insert_team" on public.client_mission_access for insert to authenticated
  with check (mission_id in (select public.get_my_mission_ids()));
create policy "cma_update_team" on public.client_mission_access for update to authenticated
  using (mission_id in (select public.get_my_mission_ids()));
create policy "cma_delete_team" on public.client_mission_access for delete to authenticated
  using (mission_id in (select public.get_my_mission_ids()));
grant insert, update, delete on public.client_mission_access to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['org_subscriptions', 'org_subscription_features', 'org_quota_limits'] loop
    execute format('drop trigger if exists trg_guard_%s_writes on public.%I', t, t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

drop policy if exists "os_org" on public.org_subscriptions;
create policy "os_org" on public.org_subscriptions for all to authenticated
  using (organization_id = public.get_my_organization_id() and not public.is_client_role())
  with check (organization_id = public.get_my_organization_id() and not public.is_client_role());
drop policy if exists "osf_org" on public.org_subscription_features;
create policy "osf_org" on public.org_subscription_features for all to authenticated
  using (exists (select 1 from public.org_subscriptions s where s.id = org_subscription_features.subscription_id
    and s.organization_id = public.get_my_organization_id() and not public.is_client_role()))
  with check (exists (select 1 from public.org_subscriptions s where s.id = org_subscription_features.subscription_id
    and s.organization_id = public.get_my_organization_id() and not public.is_client_role()));
drop policy if exists "oql_org" on public.org_quota_limits;
create policy "oql_org" on public.org_quota_limits for all to authenticated
  using (organization_id = public.get_my_organization_id() and not public.is_client_role())
  with check (organization_id = public.get_my_organization_id() and not public.is_client_role());
