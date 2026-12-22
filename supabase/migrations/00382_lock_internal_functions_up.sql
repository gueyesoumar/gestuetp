-- 00382 : réserve les fonctions internes au serveur (service_role).
--
-- Supabase accorde par défaut EXECUTE à anon ET authenticated sur toute fonction créée
-- dans public. « revoke ... from public » ne retire pas ces droits nominatifs : il faut
-- aussi citer anon et authenticated.
--
-- Les appelants légitimes ne changent pas : Edge Functions (service_role), pg_cron et
-- fonctions ou triggers SECURITY DEFINER (exécutés avec les droits du propriétaire).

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

-- Prochaines fonctions : plus de droit nominatif automatique. Une fonction appelée par le
-- navigateur doit porter un « grant execute ... to authenticated » explicite.
-- PostgreSQL accorde encore EXECUTE à PUBLIC par défaut : une fonction interne doit
-- toujours porter « revoke all ... from public ».
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
