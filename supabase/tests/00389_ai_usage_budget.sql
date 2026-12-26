-- Contrôle de 00389, à lancer sur snayz : tout est annulé à la fin. Chaque ligne doit afficher « OK ».
begin;
create temp table t_out (n int generated always as identity, controle text, resultat text) on commit drop;
do $$
declare v_org uuid; v_user uuid; v_other uuid; r text;
begin
  insert into public.organizations (name, slug, types) values ('Test budget IA', 'test-budget-ia-00389', '{cabinet}') returning id into v_org;
  select id into v_user from public.users where is_active limit 1;
  select id into v_other from public.users where is_active and id <> v_user limit 1;
  delete from public.ai_usage_requests;

  insert into t_out (controle, resultat) select 'premier appel', case when public.ai_usage_gate(v_org, v_user) = 'ok' then 'OK' else 'ÉCHEC' end;
  for i in 2..30 loop r := public.ai_usage_gate(v_org, v_user); end loop;
  insert into t_out (controle, resultat) values ('30e appel accepté', case when r = 'ok' then 'OK' else 'ÉCHEC' end);
  insert into t_out (controle, resultat) select '31e appel refusé', case when public.ai_usage_gate(v_org, v_user) = 'rate_limited' then 'OK' else 'ÉCHEC' end;
  insert into t_out (controle, resultat) select 'étape automatique non comptée', case when public.ai_usage_gate(v_org, v_user, true) = 'ok' then 'OK' else 'ÉCHEC' end;
  insert into t_out (controle, resultat) select 'autre personne non bloquée', case when public.ai_usage_gate(v_org, v_other) = 'ok' then 'OK' else 'ÉCHEC' end;
  update public.ai_usage_requests set created_at = now() - interval '61 minutes' where user_id = v_user;
  insert into t_out (controle, resultat) select 'accepté une heure plus tard', case when public.ai_usage_gate(v_org, v_user) = 'ok' then 'OK' else 'ÉCHEC' end;

  insert into public.ai_calls_log (function_name, model, success, organization_id, duration_ms, cost_estimate_usd, created_at)
  values ('test', 'test', true, v_org, 1, 500, date_trunc('month', now(), 'UTC') - interval '1 second');
  insert into t_out (controle, resultat) select 'mois précédent ignoré', case when public.ai_usage_gate(v_org, v_other) = 'ok' then 'OK' else 'ÉCHEC' end;
  insert into public.ai_calls_log (function_name, model, success, organization_id, duration_ms, cost_estimate_usd) values ('test', 'test', true, v_org, 1, 20);
  insert into t_out (controle, resultat) select 'budget de 20 $ atteint', case when public.ai_usage_gate(v_org, v_other) = 'budget_reached' then 'OK' else 'ÉCHEC' end;
  insert into t_out (controle, resultat) select 'budget atteint, étape automatique', case when public.ai_usage_gate(v_org, v_other, true) = 'budget_reached' then 'OK' else 'ÉCHEC' end;
  insert into public.org_entitlements (organization_id, key, limit_value, source) values (v_org, 'ai_budget_usd', 50, 'manual');
  insert into t_out (controle, resultat) select 'budget relevé à 50 $', case when public.ai_usage_gate(v_org, v_other) = 'ok' then 'OK' else 'ÉCHEC' end;
  update public.org_entitlements set status = 'suspended' where organization_id = v_org and key = 'ai_budget_usd';
  insert into t_out (controle, resultat) select 'relèvement suspendu : 20 $', case when public.ai_usage_gate(v_org, v_other) = 'budget_reached' then 'OK' else 'ÉCHEC' end;
  update public.org_entitlements set status = 'active', limit_value = null where organization_id = v_org and key = 'ai_budget_usd';
  insert into t_out (controle, resultat) select 'sans limite', case when public.ai_usage_gate(v_org, v_other) = 'ok' then 'OK' else 'ÉCHEC' end;
  insert into t_out (controle, resultat) select 'organisation inconnue refusée', case when public.ai_usage_gate(null, v_user) = 'unavailable' then 'OK' else 'ÉCHEC' end;
end $$;
insert into t_out (controle, resultat)
select 'fonction interdite à ' || r, case when has_function_privilege(r, 'public.ai_usage_gate(uuid,uuid,boolean)', 'execute') then 'ÉCHEC' else 'OK' end from unnest(array['anon','authenticated']) r
union all select 'fonction permise au serveur', case when has_function_privilege('service_role', 'public.ai_usage_gate(uuid,uuid,boolean)', 'execute') then 'OK' else 'ÉCHEC' end
union all select 'table interdite à ' || r, case when has_table_privilege(r, 'public.ai_usage_requests', 'select,insert,update,delete') then 'ÉCHEC' else 'OK' end from unnest(array['anon','authenticated']) r;
select controle, resultat from t_out order by n;
rollback;
