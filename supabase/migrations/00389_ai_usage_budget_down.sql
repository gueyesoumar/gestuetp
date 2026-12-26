-- 00389 (down) : retire le budget d'IA. Redéployer d'abord les Edge Functions précédentes :
-- les nouvelles refusent tout appel si ai_usage_gate() est absente.
drop function if exists public.ai_usage_gate(uuid, uuid, boolean);
drop index if exists public.idx_aic_org_created;
drop table if exists public.ai_usage_requests;
