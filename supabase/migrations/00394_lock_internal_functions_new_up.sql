-- Migration 00394 : rejoue la liste de 00382 pour les fonctions créées après la version de production.
-- 00382 ignore les fonctions absentes et n'y sera pas rejouée. Sans effet sur la base de test.
do $$
declare
  v_names constant text[] := array[
    '_capability_write_allowed', '_promote_finding_core', 'apply_entitlement_template',
    'apply_plan', 'auto_promote_mission_findings', 'compute_vendor_assessment_score',
    'connector_secret_read', 'connector_secret_store', 'create_mission_tx',
    'entitlement_allows', 'expire_trials', 'gate_coverage_audit', 'get_entity_descendants',
    'provision_org_baseline', 'recompute_feature_entitlement', 'refresh_org_capabilities',
    'supersede_risk_acceptances', 'sync_self_assessment_template', 'verify_activity_chain',
    'verify_entitlement_invariance', 'verify_probative_chain'
  ];
  f regprocedure;
begin
  -- Par nom : couvre toutes les signatures, et ignore une fonction absente de la base
  -- (la production n'a pas encore toutes celles de staging).
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = any (v_names)
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
