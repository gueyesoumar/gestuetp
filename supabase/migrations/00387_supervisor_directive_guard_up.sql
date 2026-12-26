-- Directives du régulateur : l'organisation supervisée les exécute, elle ne les réécrit pas.
-- Émission, vérification et réponse passent par les fonctions request_risk_treatment,
-- verify_risk_treatment et respond_risk_directive (SECURITY DEFINER, hors de cette garde).

create or replace function public.guard_risk_treatment_action_writes()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- Champs de pilotage laissés à l'organisation sur une directive.
  v_directive constant text[] := array['status', 'option', 'control_id', 'owner_user_id', 'cost_estimate', 'updated_at'];
  -- Champs que seul le circuit de supervision remplit.
  v_supervision constant text[] := array['origin', 'requested_by', 'verification_status', 'verified_by', 'verified_at', 'client_response', 'client_responded_at'];
begin
  if current_user not in ('authenticated', 'anon') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    if new.origin is distinct from 'internal' or new.requested_by is not null
       or new.verified_by is not null or new.verified_at is not null
       or new.client_response is not null or new.client_responded_at is not null
       or new.verification_status in ('verified', 'rejected') then
      raise exception 'Une directive est émise par le régulateur' using errcode = '42501';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.origin = 'supervisor_directive' then
      raise exception 'Une directive du régulateur ne peut pas être supprimée.' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_supervision) k)
     is distinct from (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_supervision) k) then
    raise exception 'Champ réservé au circuit de supervision' using errcode = '42501';
  end if;

  if old.origin = 'supervisor_directive' then
    if (to_jsonb(new) - v_directive) is distinct from (to_jsonb(old) - v_directive) then
      raise exception 'Le contenu et l''échéance d''une directive sont fixés par le régulateur.' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status and old.verification_status = 'verified' then
      raise exception 'Cette directive a été vérifiée par le régulateur : son statut est définitif.' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status and new.status = 'cancelled' then
      raise exception 'Une directive du régulateur ne peut pas être annulée.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_risk_treatment_action_writes() from public, anon, authenticated;

drop trigger if exists trg_guard_risk_treatment_actions_writes on public.risk_treatment_actions;
create trigger trg_guard_risk_treatment_actions_writes
  before insert or update or delete on public.risk_treatment_actions
  for each row execute function public.guard_risk_treatment_action_writes();

-- Reprend 00384 et y ajoute les directives.
create or replace function public.guard_risk_scenario_delete()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_table text;
  v_found boolean;
begin
  if current_user not in ('authenticated', 'anon') then return old; end if;
  -- Ces tables n'existent pas encore dans tous les environnements.
  foreach v_table in array array['risk_acceptances', 'risk_reviews'] loop
    if to_regclass('public.' || v_table) is not null then
      execute format('select exists (select 1 from public.%I where risk_scenario_id = $1)', v_table) into v_found using old.id;
      if v_found then
        raise exception 'Ce risque a déjà été accepté ou revu : clôturez-le par une revue pour garder son historique.' using errcode = 'P0001';
      end if;
    end if;
  end loop;
  -- La suppression en cascade effacerait la directive avec le risque.
  if exists (select 1 from public.risk_treatment_actions where risk_scenario_id = old.id and origin = 'supervisor_directive') then
    raise exception 'Ce risque porte une directive du régulateur : il ne peut pas être supprimé.' using errcode = 'P0001';
  end if;
  return old;
end;
$$;
revoke all on function public.guard_risk_scenario_delete() from public, anon, authenticated;
