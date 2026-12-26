-- Migration 00393 : remet les bases au même niveau.
-- 00148 et 00153 étaient notées comme appliquées sur la base de test sans y avoir été exécutées. Leur
-- contenu est rejoué ici ; sans effet en production, sauf pour les transitions de phase (2).

-- 1. Le client voit les évaluations et constats à partir de sa phase de validation (00148).
drop policy if exists "cp_assessments_select" on public.control_assessments;
create policy "cp_assessments_select"
  on public.control_assessments for select to authenticated
  using (
    public.is_client_role()
    and mission_id in (select public.get_my_client_mission_ids())
    and mission_id in (select id from public.missions where status in ('client_review', 'closure'))
  );

drop policy if exists "cp_findings_select" on public.assessment_findings;
create policy "cp_findings_select"
  on public.assessment_findings for select to authenticated
  using (
    public.is_client_role()
    and assessment_id in (
      select ca.id from public.control_assessments ca
      where ca.mission_id in (select public.get_my_client_mission_ids())
        and ca.mission_id in (select id from public.missions where status in ('client_review', 'closure'))
    )
  );

-- 2. Transitions de phase. 00148 refusait des sauts voulus par le serveur, sans que rien ne s'affiche :
--    affecter les contrôles d'une mission sans questionnaire (initialization -> planning), soumettre
--    un premier contrôle avant la fin de la planification (-> fieldwork), et créer une démonstration,
--    placée directement dans sa phase. Le navigateur reste limité à deux transitions (00380).
create or replace function public.missions_status_transition_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare o int; n int;
  idx constant text[] := array['initialization','scoping','planning','fieldwork','internal_review','client_review','closure'];
  fwd constant text[] := array[
    'initialization->scoping','initialization->planning','initialization->fieldwork',
    'scoping->planning','scoping->fieldwork','planning->fieldwork',
    'fieldwork->internal_review','internal_review->client_review',
    'internal_review->closure','client_review->closure'
  ];
begin
  if new.status = old.status then return new; end if;
  if new.is_demo and current_user not in ('authenticated', 'anon') then return new; end if;
  o := array_position(idx, old.status::text);
  n := array_position(idx, new.status::text);
  if o is null or n is null then
    raise exception 'Statut de mission invalide : % -> %', old.status, new.status;
  end if;
  if n < o then return new; end if; -- retour arrière (reprise, réouverture) autorisé
  if (old.status::text || '->' || new.status::text) = any(fwd) then return new; end if;
  raise exception 'Transition de mission interdite (saut d''étape) : % -> %', old.status, new.status;
end $$;
revoke all on function public.missions_status_transition_guard() from public, anon, authenticated;

drop trigger if exists trg_missions_status_guard on public.missions;
create trigger trg_missions_status_guard
  before update of status on public.missions
  for each row execute function public.missions_status_transition_guard();

-- 3. Supprimer un auditeur ne supprime plus ses évaluations (00148).
alter table public.control_assessments drop constraint if exists control_assessments_auditor_id_fkey;
alter table public.control_assessments alter column auditor_id drop not null;
alter table public.control_assessments
  add constraint control_assessments_auditor_id_fkey
  foreign key (auditor_id) references public.users(id) on delete set null;

-- 4. Logos des clients : écriture réservée au cabinet de la fiche client (00153).
drop policy if exists "clb_insert_auth" on storage.objects;
drop policy if exists "clb_update_auth" on storage.objects;
drop policy if exists "clb_delete_auth" on storage.objects;
do $$
declare
  c_own constant text := $c$(
    bucket_id = 'client-branding'
    and (storage.foldername(name))[1] = 'client-logos'
    and exists (
      select 1 from public.cabinet_clients cc
      where cc.id::text = (storage.foldername(objects.name))[2]
        and cc.cabinet_id = public.get_my_organization_id()
    )
  )$c$;
begin
  drop policy if exists "clb_insert_own_cabinet" on storage.objects;
  execute 'create policy "clb_insert_own_cabinet" on storage.objects for insert to authenticated with check ' || c_own;
  drop policy if exists "clb_update_own_cabinet" on storage.objects;
  execute 'create policy "clb_update_own_cabinet" on storage.objects for update to authenticated using ' || c_own || ' with check ' || c_own;
  drop policy if exists "clb_delete_own_cabinet" on storage.objects;
  execute 'create policy "clb_delete_own_cabinet" on storage.objects for delete to authenticated using ' || c_own;
end $$;
