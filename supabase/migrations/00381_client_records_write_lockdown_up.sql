-- Migration 00381 : verrouillage des écritures directes sur les fiches clients et les contacts portail
--
-- Les policies 00083 (cabinet_clients_*_can_manage) vérifiaient le cabinet et la permission, mais
-- pas l'organisation visée : une personne ayant can_manage_clients pouvait rattacher n'importe
-- quelle organisation (client_org_id), puis lire ses contacts et ses risques, ou marquer la fiche
-- « démo » pour faire supprimer des comptes par delete-demo-data. Les policies cpc_* (00219)
-- suivaient ce rattachement.
--
-- Principe : aucun écran n'écrit directement dans ces tables. Toute écriture passe par les Edge
-- Functions (create-client, update-client, invite-*, seed/delete-demo-data) en service_role.
-- Les policies de lecture ne changent pas.

-- 1. Droits de table
revoke insert, update, delete, truncate on public.cabinet_clients from authenticated, anon;
revoke insert, update, delete, truncate on public.client_portal_contacts from authenticated, anon;

-- 2. Policies d'écriture
drop policy if exists "cabinet_clients_insert_can_manage" on public.cabinet_clients;
drop policy if exists "cabinet_clients_update_can_manage" on public.cabinet_clients;
drop policy if exists "cabinet_clients_delete_can_manage" on public.cabinet_clients;

drop policy if exists "cpc_insert_cabinet" on public.client_portal_contacts;
drop policy if exists "cpc_update_cabinet" on public.client_portal_contacts;
drop policy if exists "cpc_delete_cabinet" on public.client_portal_contacts;

-- 3. Trigger : protège encore si un script rétablit les droits de table et une policy.
-- SECURITY INVOKER obligatoire (même modèle que 00168 et 00380) : en SECURITY DEFINER,
-- current_user serait le propriétaire de la fonction et la garde sauterait.
-- Les cascades de clés étrangères s'exécutent avec le rôle propriétaire : elles passent.
create or replace function public.guard_server_only_writes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    raise exception 'Écriture réservée au serveur' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

comment on function public.guard_server_only_writes() is
  'Refuse toute écriture directe depuis le navigateur. Doit rester SECURITY INVOKER.';

drop trigger if exists trg_guard_cabinet_clients_writes on public.cabinet_clients;
create trigger trg_guard_cabinet_clients_writes
  before insert or update or delete on public.cabinet_clients
  for each row execute function public.guard_server_only_writes();

drop trigger if exists trg_guard_client_portal_contacts_writes on public.client_portal_contacts;
create trigger trg_guard_client_portal_contacts_writes
  before insert or update or delete on public.client_portal_contacts
  for each row execute function public.guard_server_only_writes();
