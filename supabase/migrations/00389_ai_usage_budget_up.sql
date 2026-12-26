-- 00389 (up) : budget mensuel d'IA par organisation et limite horaire par personne.
--
-- Avant chaque analyse, les Edge Functions appellent ai_usage_gate(). La fonction compare
-- les coûts estimés du mois (ai_calls_log) au plafond de l'organisation, puis réserve une
-- demande pour la personne. La réservation est faite avant l'appel au modèle : des demandes
-- simultanées ne contournent pas la limite horaire.
--
-- Plafond : org_entitlements, clé « ai_budget_usd » (dollars par mois). Sans ligne active : 20 $.
-- Une ligne active sans limite signifie « illimité ».

create table if not exists public.ai_usage_requests (
  id              bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id         uuid not null references public.users(id) on delete cascade,
  created_at      timestamptz not null default now()
);
comment on table public.ai_usage_requests is
  'Demandes d''IA récentes, pour la limite horaire par personne. Écrite par ai_usage_gate() seulement, purgée après 24 h.';
create index if not exists idx_ai_usage_requests_user on public.ai_usage_requests (user_id, created_at);
create index if not exists idx_aic_org_created on public.ai_calls_log (organization_id, created_at);

-- Aucune policy : seul le serveur (service_role) y accède.
alter table public.ai_usage_requests enable row level security;
revoke all on table public.ai_usage_requests from public, anon, authenticated;

create or replace function public.ai_usage_gate(p_org uuid, p_user uuid, p_automatic boolean default false)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  c_default_budget constant int := 20;
  c_hourly_limit   constant int := 30;
  v_budget numeric;
  v_spent  numeric;
  v_recent int;
begin
  if p_org is null or p_user is null then return 'unavailable'; end if;

  select e.limit_value into v_budget
  from public.org_entitlements e
  where e.organization_id = p_org and e.key = 'ai_budget_usd'
    and (e.status = 'active'
         or (e.status = 'trial' and (e.trial_ends_at is null or e.trial_ends_at > now())));
  if not found then v_budget := c_default_budget; end if;

  if v_budget is not null then
    select coalesce(sum(l.cost_estimate_usd), 0) into v_spent
    from public.ai_calls_log l
    where l.organization_id = p_org and l.created_at >= date_trunc('month', now(), 'UTC');
    if v_spent >= v_budget then return 'budget_reached'; end if;
  end if;

  -- Étape automatique (lecture d'un document déposé) : budget seulement.
  if p_automatic then return 'ok'; end if;

  -- Une demande à la fois par personne, le temps de compter et de réserver.
  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || p_user::text, 0));
  delete from public.ai_usage_requests where user_id = p_user and created_at < now() - interval '24 hours';
  select count(*) into v_recent
  from public.ai_usage_requests
  where user_id = p_user and created_at > now() - interval '1 hour';
  if v_recent >= c_hourly_limit then return 'rate_limited'; end if;

  insert into public.ai_usage_requests (organization_id, user_id) values (p_org, p_user);
  return 'ok';
end $$;
comment on function public.ai_usage_gate(uuid, uuid, boolean) is
  'Autorise ou refuse un appel IA : ok, budget_reached, rate_limited ou unavailable. Réservée au serveur.';
revoke all on function public.ai_usage_gate(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.ai_usage_gate(uuid, uuid, boolean) to service_role;
