-- Retour arrière de 00382. ATTENTION : rouvre des fonctions internes au navigateur.
-- verify_probative_chain reste volontairement fermée.
-- À n'utiliser qu'en dernier recours ; préférer un grant ciblé sur la fonction bloquée.
alter default privileges for role postgres in schema public
  grant execute on functions to anon, authenticated;

do $$
declare
  v_names constant text[] := array[
    '_capability_write_allowed', '_promote_finding_core', 'apply_entitlement_template',
    'apply_plan', 'auto_promote_mission_findings', 'compute_vendor_assessment_score',
    'connector_secret_read', 'connector_secret_store', 'create_mission_tx',
    'entitlement_allows', 'expire_trials', 'gate_coverage_audit', 'get_entity_descendants',
    'provision_org_baseline', 'recompute_feature_entitlement', 'refresh_org_capabilities',
    'supersede_risk_acceptances', 'sync_self_assessment_template', 'verify_activity_chain',
    'verify_entitlement_invariance'
  ];
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = any (v_names)
  loop
    execute format('grant execute on function %s to anon', f);
    -- Ces quatre fonctions étaient déjà fermées à authenticated avant 00382.
    if f::text !~ '(_capability_write_allowed|_promote_finding_core|apply_entitlement_template|entitlement_allows)\(' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
