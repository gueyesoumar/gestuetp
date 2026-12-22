-- Failles volontaires, injectées par scripts/test-access.sh --selftest dans la transaction annulée
-- de isolation.sql. Chaque ligne « attendu » doit alors ressortir en ÉCHEC.
create policy zz1 on public.missions for select to authenticated using (true);
alter table public.risk_scenarios disable row level security;
create policy zz2 on public.policies for select to authenticated using (true);
create policy zz3 on public.organizations for update to authenticated using (true);
create policy zz4 on public.comments for insert to authenticated with check (true);
create policy zz5 on public.org_sectors for select to authenticated using (true);
create policy zz6 on public.users for select to anon using (true);
-- attendu: ÉCHEC lecture,missions
-- attendu: ÉCHEC lecture,policies
-- attendu: ÉCHEC lecture,org_sectors
-- attendu: ÉCHEC lecture,users
-- attendu: ÉCHEC lecture,risk_scenarios
-- attendu: ÉCHEC insertion,comments
-- attendu: ÉCHEC insertion,risk_scenarios
-- attendu: ÉCHEC modification,organizations
-- attendu: ÉCHEC modification,risk_scenarios
-- attendu: ÉCHEC suppression,risk_scenarios
