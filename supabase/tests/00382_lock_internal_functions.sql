-- Contrôle de la migration 00382. Tout s'exécute dans une transaction ANNULÉE à la fin.
-- Résultat attendu : « OK » sur chaque ligne (« ABSENTE » si la fonction n'existe pas ici).
begin;
create temp table lock_results (scenario text, result text) on commit drop;
grant all on lock_results to anon, authenticated, service_role;

do $$
declare
  r text; n text; f record; v_args text; v_state text;
  v_names constant text[] := array[
    '_capability_write_allowed', '_promote_finding_core', 'apply_entitlement_template',
    'apply_plan', 'auto_promote_mission_findings', 'compute_vendor_assessment_score',
    'connector_secret_read', 'connector_secret_store', 'create_mission_tx',
    'entitlement_allows', 'expire_trials', 'gate_coverage_audit', 'get_entity_descendants',
    'provision_org_baseline', 'recompute_feature_entitlement', 'refresh_org_capabilities',
    'supersede_risk_acceptances', 'sync_self_assessment_template', 'verify_activity_chain',
    'verify_entitlement_invariance', 'verify_probative_chain'];
begin
  foreach n in array v_names loop
    if not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = n) then
      insert into lock_results values (n, 'ABSENTE');
      continue;
    end if;
    for f in select p.oid, p.proargtypes from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = n loop
      -- Appel réel avec des arguments NULL : le refus doit venir du droit d'exécution (42501).
      select coalesce(string_agg('null::' || format_type(t, null), ', '), '') into v_args
      from unnest(f.proargtypes) t;
      foreach r in array array['anon', 'authenticated'] loop
        v_state := 'acceptée';
        perform set_config('role', r, true);
        begin
          execute format('select * from public.%I(%s)', n, v_args);
        exception when others then v_state := sqlstate;
        end;
        perform set_config('role', 'none', true);
        insert into lock_results values (n || ' refusée à ' || r,
          case when v_state = '42501' and not has_function_privilege(r, f.oid, 'EXECUTE')
            then 'OK' else 'ÉCHEC : ' || v_state end);
      end loop;
      insert into lock_results values (n || ' ouverte au serveur',
        case when has_function_privilege('service_role', f.oid, 'EXECUTE') then 'OK' else 'ÉCHEC' end);
    end loop;
  end loop;

  -- Une nouvelle fonction interne doit être fermée avec le seul « revoke from public ».
  create function public._test_00382() returns int language sql as 'select 1';
  revoke all on function public._test_00382() from public;
  insert into lock_results values ('Nouvelle fonction fermée par défaut',
    case when has_function_privilege('anon', 'public._test_00382()', 'EXECUTE')
      or has_function_privilege('authenticated', 'public._test_00382()', 'EXECUTE')
      then 'ÉCHEC' else 'OK' end);
end $$;

select * from lock_results order by result <> 'OK' desc, scenario;
rollback;
