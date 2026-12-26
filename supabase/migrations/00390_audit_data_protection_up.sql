-- Migration 00390 : protection des données d'audit.
--   1. Une ligne liée à un risque (revue, acceptation, action, lien...) doit appartenir à la même
--      organisation que ce risque. Les règles d'accès ne vérifiaient que l'organisation de la ligne.
--   2. Une preuve de mission n'est supprimable que par l'équipe, et jusqu'à la clôture. Lire un
--      fichier donnait jusqu'ici le droit de le remplacer et de le supprimer.
--   3. Une mission clôturée ne reçoit plus de preuve : son dossier se consulte seulement.
-- Rejouable. Les tables absentes de la base sont ignorées : voir 00391.

create or replace function public.guard_risk_scenario_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.risk_scenarios s
    where s.id = new.risk_scenario_id and s.organization_id = new.organization_id
  ) then
    raise exception 'Ce risque n''appartient pas à votre organisation.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_risk_scenario_org() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['risk_control_links', 'incident_risk_links', 'policy_risk_links', 'risk_reviews',
    'risk_acceptances', 'risk_treatment_actions', 'risk_scenario_nodes'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_a_guard_risk_org on public.%I', t);
      -- « a » : passe avant les autres déclencheurs, exécutés par ordre alphabétique.
      execute format('create trigger trg_a_guard_risk_org before insert or update of risk_scenario_id, organization_id
        on public.%I for each row execute function public.guard_risk_scenario_org()', t);
    end if;
  end loop;
end $$;

-- Mission dont l'appelant est membre (les contacts clients en sont exclus) et non clôturée.
create or replace function public.can_delete_mission_evidence(p_mission_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.missions m
    where m.id::text = p_mission_id and m.status <> 'closure'
      and m.id in (select public.get_my_mission_ids())
  );
$$;
revoke all on function public.can_delete_mission_evidence(text) from public, anon;
grant execute on function public.can_delete_mission_evidence(text) to authenticated;

create or replace function public.can_delete_document_object(object_name text)
returns boolean
language sql
stable
set search_path = public
as $$
  select (storage.foldername(object_name))[1] = 'missions'
    and public.can_delete_mission_evidence((storage.foldername(object_name))[2]);
$$;
revoke all on function public.can_delete_document_object(text) from public, anon;
grant execute on function public.can_delete_document_object(text) to authenticated;

-- Remplacer un fichier : aucun écran ne le fait.
drop policy if exists "documents_update_scoped" on storage.objects;
drop policy if exists "documents_delete_scoped" on storage.objects;
create policy "documents_delete_scoped" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.can_delete_document_object(name));

drop policy if exists "documents_delete_client" on public.documents;
drop policy if exists "documents_delete_team" on public.documents;
create policy "documents_delete_team" on public.documents for delete to authenticated
  using (public.can_delete_mission_evidence(mission_id::text));

-- Mission non clôturée accessible à l'appelant (équipe, client ou super-administrateur).
create or replace function public.can_add_mission_evidence(p_mission_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.missions m
    where m.id::text = p_mission_id and m.status <> 'closure'
      and (m.id in (select public.get_my_mission_ids())
        or m.id in (select public.get_my_client_mission_ids())
        or public.is_platform_owner())
  );
$$;
revoke all on function public.can_add_mission_evidence(text) from public, anon;
grant execute on function public.can_add_mission_evidence(text) to authenticated;

-- Règles restrictives : elles s'ajoutent aux règles d'ajout existantes, sans rien ouvrir.
drop policy if exists "documents_open_mission_insert" on public.documents;
create policy "documents_open_mission_insert" on public.documents as restrictive for insert to authenticated
  with check (public.can_add_mission_evidence(mission_id::text));
drop policy if exists "documents_open_mission_upload" on storage.objects;
create policy "documents_open_mission_upload" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'documents' or (storage.foldername(name))[1] is distinct from 'missions'
    or public.can_add_mission_evidence((storage.foldername(name))[2]));
