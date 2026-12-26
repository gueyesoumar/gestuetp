-- Campagnes et configuration de l'organisation : fin des écritures directes trop larges.
--  1. audit_campaigns et tenant_configs : aucun écran ne les modifie, le serveur seul écrit
--     (manage-campaign vérifie can_create_campaign).
--  2. organizations : can_edit_organization ne porte que sur l'identité et les coordonnées.
--     Offre, remise, activation, moteur de mission et réglages IA passent par le serveur.

-- 1. Campagnes et configuration de marque -----------------------------------------------------
drop policy if exists "campaigns_update_owner" on public.audit_campaigns;
drop policy if exists "tenant_configs_update_members" on public.tenant_configs;
revoke insert, update, delete on public.audit_campaigns, public.tenant_configs from anon, authenticated;

drop trigger if exists trg_guard_audit_campaigns_writes on public.audit_campaigns;
create trigger trg_guard_audit_campaigns_writes
  before insert or update or delete on public.audit_campaigns
  for each row execute function public.guard_server_only_writes();
drop trigger if exists trg_guard_tenant_configs_writes on public.tenant_configs;
create trigger trg_guard_tenant_configs_writes
  before insert or update or delete on public.tenant_configs
  for each row execute function public.guard_server_only_writes();

-- 2. Organisation : liste blanche des champs du formulaire ------------------------------------
-- Un champ ajouté plus tard est protégé par défaut.
create or replace function public.guard_organization_writes()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_allowed constant text[] := array[
    'name', 'slug', 'website', 'phone', 'address', 'city', 'country',
    'registration_number', 'sector', 'description', 'updated_at'
  ];
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if (to_jsonb(new) - v_allowed) is distinct from (to_jsonb(old) - v_allowed) then
    raise exception 'Champ de l''organisation réservé au serveur' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_organization_writes() from public, anon, authenticated;

drop trigger if exists trg_guard_organizations_writes on public.organizations;
create trigger trg_guard_organizations_writes
  before update on public.organizations
  for each row execute function public.guard_organization_writes();
