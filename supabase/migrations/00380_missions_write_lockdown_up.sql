-- Migration 00380 : verrouillage des écritures directes sur missions
--
-- Les policies 00060 (missions_insert_cabinet, missions_update_cabinet) laissaient tout membre
-- d'un cabinet créer une mission ou en modifier toutes les colonnes. Conséquences : viser
-- l'organisation d'un tiers (client_id) et lire son registre de risques, se nommer chef de
-- mission, marquer une mission « démo » pour la supprimer, clôturer sans évaluation approuvée.
--
-- Principe : liste blanche. Depuis le navigateur, seuls restent modifiables le statut (deux
-- transitions) et la conclusion d'audit. Tout le reste passe par les Edge Functions
-- (service_role) ou des fonctions SECURITY DEFINER, qui portent leurs propres contrôles.
-- Une colonne ajoutée plus tard est protégée d'office.

-- ---------------------------------------------------------------------------
-- 1. Droits de table : liste blanche de colonnes
-- ---------------------------------------------------------------------------
revoke insert, update, delete, truncate on public.missions from authenticated, anon;
grant update (status, audit_conclusion, audit_conclusion_comment) on public.missions to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Policies : qui peut modifier
-- ---------------------------------------------------------------------------
-- Chef de mission et associé, plus can_assign_team pour la validation du cadrage (le trigger
-- ci-dessous détaille). Toujours dans sa propre organisation : l'ancienne policy
-- missions_update_lead_associate permettait de déplacer une mission vers un autre cabinet.
drop policy if exists "missions_insert_cabinet" on public.missions;
drop policy if exists "missions_update_cabinet" on public.missions;
drop policy if exists "missions_update_lead_associate" on public.missions;

create policy "missions_update_managers"
  on public.missions for update
  to authenticated
  using (
    cabinet_id = public.get_my_organization_id()
    and (
      lead_auditor_id = public.get_my_user_id()
      or associate_id = public.get_my_user_id()
      or public.has_cabinet_permission('can_assign_team')
    )
  )
  with check (
    cabinet_id = public.get_my_organization_id()
    and (
      lead_auditor_id = public.get_my_user_id()
      or associate_id = public.get_my_user_id()
      or public.has_cabinet_permission('can_assign_team')
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Trigger : quoi, et dans quel état
-- ---------------------------------------------------------------------------
-- Reprend aussi la liste blanche des colonnes : si un script rétablit les droits de table
-- (réinitialisation de la base), les colonnes sensibles restent protégées.
-- SECURITY INVOKER obligatoire (même modèle que 00168) : en SECURITY DEFINER, current_user
-- serait le propriétaire de la fonction et la garde sauterait.
create or replace function public.guard_missions_client_writes()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- updated_at et closed_at sont posées par d'autres triggers, jamais par l'appelant.
  v_open constant text[] := array['status', 'audit_conclusion', 'audit_conclusion_comment', 'updated_at', 'closed_at'];
  v_manager boolean;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    raise exception 'Création de mission réservée au serveur' using errcode = '42501';
  end if;

  if (to_jsonb(new) - v_open) is distinct from (to_jsonb(old) - v_open) then
    raise exception 'Modification de mission réservée au serveur' using errcode = '42501';
  end if;

  v_manager := coalesce(public.get_my_user_id() in (old.lead_auditor_id, old.associate_id), false);

  if new.status is distinct from old.status then
    if old.status = 'scoping' and new.status = 'planning' then
      if not v_manager and not coalesce(public.has_cabinet_permission('can_assign_team'), false) then
        raise exception 'Validation du cadrage non autorisée' using errcode = '42501';
      end if;
    elsif old.status = 'fieldwork' and new.status = 'internal_review' then
      if not v_manager then
        raise exception 'Passage en revue réservé au chef de mission et à l''associé' using errcode = '42501';
      end if;
    else
      raise exception 'Changement de statut réservé au serveur' using errcode = '42501';
    end if;
  end if;

  if new.audit_conclusion is distinct from old.audit_conclusion
     or new.audit_conclusion_comment is distinct from old.audit_conclusion_comment then
    if not v_manager then
      raise exception 'Conclusion réservée au chef de mission et à l''associé' using errcode = '42501';
    end if;
    -- Une mission clôturée sans conclusion peut être complétée une fois, puis tout est figé.
    if old.status = 'closure' and old.audit_conclusion is not null then
      raise exception 'Conclusion figée depuis la clôture' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

comment on function public.guard_missions_client_writes() is
  'Liste blanche des écritures de missions depuis le navigateur (statut, conclusion). Doit rester SECURITY INVOKER.';

drop trigger if exists trg_guard_missions_client_writes on public.missions;
create trigger trg_guard_missions_client_writes
  before insert or update on public.missions
  for each row execute function public.guard_missions_client_writes();

-- ---------------------------------------------------------------------------
-- 4. Campagnes : création et suppression par l'Edge Function manage-campaign
-- ---------------------------------------------------------------------------
drop policy if exists "campaigns_insert_owner" on public.audit_campaigns;
drop policy if exists "campaigns_delete_owner" on public.audit_campaigns;
