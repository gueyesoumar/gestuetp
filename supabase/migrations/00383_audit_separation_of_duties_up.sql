-- Migration 00383 : séparation des tâches sur l'évaluation, la validation, les accès portail et les abonnements
--
-- L'interface et les Edge Functions imposaient la revue, mais la base laissait :
--   - l'auditeur affecté approuver directement son propre contrôle ;
--   - tout membre de la mission enregistrer une validation officielle ;
--   - tout membre de la mission ouvrir ou retirer un accès portail, même à un contact tiers ;
--   - tout membre du cabinet modifier ses abonnements et ses quotas.
--
-- Principe : l'auditeur écrit ses travaux ; soumettre, valider, inviter et facturer passent par le
-- serveur (service_role ou fonctions SECURITY DEFINER). Les policies de lecture ne changent pas.

-- 1. Évaluations : l'auditeur affecté, en brouillon ou rejeté, sur ses travaux uniquement.
revoke insert, delete, truncate on public.control_assessments from authenticated, anon;
revoke update on public.control_assessments from anon;

-- Le chef de mission et l'associé décident par review-assessment, sans réécrire les travaux d'un autre.
drop policy if exists "ca_update_lead_associate" on public.control_assessments;

-- Liste blanche par trigger et non par droits de colonnes : review_delta (00364) n'existe pas encore
-- partout, un droit de colonne serait perdu là où 00364 passe après cette migration.
-- SECURITY INVOKER obligatoire (même modèle que 00380) : en SECURITY DEFINER, current_user serait le
-- propriétaire de la fonction et la garde sauterait.
create or replace function public.guard_control_assessment_writes()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  c_allowed constant text[] := array['evidence_notes', 'observations', 'conformity_level', 'review_delta', 'updated_at'];
begin
  if current_user in ('authenticated', 'anon')
     and (to_jsonb(new) - c_allowed) is distinct from (to_jsonb(old) - c_allowed) then
    raise exception 'Modification réservée au serveur' using errcode = '42501';
  end if;
  return new;
end;
$$;

comment on function public.guard_control_assessment_writes() is
  'Depuis le navigateur, seuls les travaux de l''auditeur sont modifiables : ni statut, ni affectation. Doit rester SECURITY INVOKER.';
revoke all on function public.guard_control_assessment_writes() from public, anon, authenticated;

drop trigger if exists trg_guard_control_assessments_writes on public.control_assessments;
create trigger trg_guard_control_assessments_writes
  before update on public.control_assessments
  for each row execute function public.guard_control_assessment_writes();

-- 2. Validations officielles : serveur uniquement (submit-*, review-assessment, client-review-assessment).
revoke insert, update, delete, truncate on public.assessment_validations from authenticated, anon;
drop policy if exists "av_insert_mission_team" on public.assessment_validations;
drop policy if exists "cp_validations_insert" on public.assessment_validations;

drop trigger if exists trg_guard_assessment_validations_writes on public.assessment_validations;
create trigger trg_guard_assessment_validations_writes
  before insert or update or delete on public.assessment_validations
  for each row execute function public.guard_server_only_writes();

-- 3. Accès portail : ouverture et retrait par le serveur (invite-client, invite-assujetti).
-- Seul le rôle d'un accès existant se change à l'écran, par une personne habilitée de la mission.
revoke insert, update, delete, truncate on public.client_mission_access from authenticated, anon;
grant update (permission) on public.client_mission_access to authenticated;
drop policy if exists "cma_insert_team" on public.client_mission_access;
drop policy if exists "cma_delete_team" on public.client_mission_access;
drop policy if exists "cma_update_team" on public.client_mission_access;
create policy "cma_update_team" on public.client_mission_access for update to authenticated
  using (
    mission_id in (select public.get_my_mission_ids())
    and (
      public.is_mission_lead_or_associate(mission_id)
      or public.has_cabinet_permission('can_assign_team')
      -- Permissions qui autorisent déjà l'invitation, donc le choix du rôle.
      or public.has_cabinet_permission('can_manage_members')
      or public.has_cabinet_permission('can_manage_subsidiaries')
    )
  )
  with check (mission_id in (select public.get_my_mission_ids()));

-- 4. Abonnements et quotas : lecture par le cabinet, écriture par le serveur.
do $$
declare
  t text;
begin
  foreach t in array array['org_subscriptions', 'org_subscription_features', 'org_quota_limits'] loop
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated, anon', t);
    execute format('drop trigger if exists trg_guard_%s_writes on public.%I', t, t);
    execute format('create trigger trg_guard_%s_writes before insert or update or delete on public.%I
      for each row execute function public.guard_server_only_writes()', t, t);
  end loop;
end $$;

drop policy if exists "os_org" on public.org_subscriptions;
create policy "os_org" on public.org_subscriptions for select to authenticated
  using (organization_id = public.get_my_organization_id() and not public.is_client_role());

drop policy if exists "osf_org" on public.org_subscription_features;
create policy "osf_org" on public.org_subscription_features for select to authenticated
  using (exists (
    select 1 from public.org_subscriptions s
    where s.id = org_subscription_features.subscription_id
      and s.organization_id = public.get_my_organization_id()
      and not public.is_client_role()
  ));

drop policy if exists "oql_org" on public.org_quota_limits;
create policy "oql_org" on public.org_quota_limits for select to authenticated
  using (organization_id = public.get_my_organization_id() and not public.is_client_role());
