drop trigger if exists trg_guard_risk_treatment_actions_writes on public.risk_treatment_actions;
drop function if exists public.guard_risk_treatment_action_writes();

-- Version de 00384.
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
  return old;
end;
$$;
revoke all on function public.guard_risk_scenario_delete() from public, anon, authenticated;
