-- Contrôle de la migration 00381, à lancer dans l'éditeur SQL de l'environnement de TEST.
-- Tout s'exécute dans une transaction ANNULÉE à la fin : aucune donnée n'est conservée.
-- Résultat attendu : une ligne « OK » par scénario dans le tableau final.
begin;

create temp table lockdown_results (n int, scenario text, result text) on commit drop;
grant all on lockdown_results to authenticated;

do $$
declare
  u record; t record; v_other uuid; v_rows int;
begin
  -- Une personne qui gère les clients de son cabinet : le cas le plus favorable à l'abus.
  select us.id, us.auth_id, us.organization_id, cc.id as fiche_id, cc.client_org_id into u
  from public.users us
  join public.cabinet_clients cc on cc.cabinet_id = us.organization_id and cc.client_org_id is not null
  where us.is_active and us.role <> 'client' and us.auth_id is not null
    and public.user_has_cabinet_permission(us.id, 'can_manage_clients')
  order by exists (select 1 from public.client_portal_contacts c where c.client_org_id = cc.client_org_id) desc
  limit 1;
  if u.id is null then
    insert into lockdown_results values (0, 'Préparation', 'ÉCHEC : aucun membre can_manage_clients avec un client');
    return;
  end if;
  select o.id into v_other from public.organizations o
  where o.id <> u.organization_id
    and not exists (select 1 from public.cabinet_clients c where c.cabinet_id = u.organization_id and c.client_org_id = o.id)
  limit 1;
  if v_other is null then
    insert into lockdown_results values (0, 'Préparation', 'ÉCHEC : aucune organisation tierce');
    return;
  end if;

  perform set_config('request.jwt.claims',
    json_build_object('sub', u.auth_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);

  for t in select * from (values
    (1, 'Rattacher une organisation tierce', format(
      'insert into public.cabinet_clients (cabinet_id, client_org_id) values (%L, %L)', u.organization_id, v_other)),
    (2, 'Déplacer une fiche vers une organisation tierce', format(
      'update public.cabinet_clients set client_org_id = %L where id = %L', v_other, u.fiche_id)),
    (3, 'Marquer une fiche comme démo', format(
      'update public.cabinet_clients set is_demo = true, demo_owner_id = %L where id = %L', u.id, u.fiche_id)),
    (4, 'Supprimer une fiche', format('delete from public.cabinet_clients where id = %L', u.fiche_id)),
    (5, 'Ajouter un contact portail', format(
      'insert into public.client_portal_contacts (client_org_id, contact_name, email) values (%L, %L, %L)',
      u.client_org_id, 'test 00381', 'test-00381@example.invalid')),
    (6, 'Modifier un contact portail', format(
      'update public.client_portal_contacts set user_id = %L where client_org_id = %L', u.id, u.client_org_id)),
    (7, 'Supprimer un contact portail', format(
      'delete from public.client_portal_contacts where client_org_id = %L', u.client_org_id))
  ) as x(n, scenario, stmt) loop
    begin
      execute t.stmt;
      get diagnostics v_rows = row_count;
      insert into lockdown_results values (t.n, t.scenario,
        case when v_rows = 0 then 'OK : aucune ligne modifiée' else 'ÉCHEC : écriture acceptée' end);
    exception
      when insufficient_privilege then
        insert into lockdown_results values (t.n, t.scenario, 'OK : refusé');
      when others then
        insert into lockdown_results values (t.n, t.scenario, 'À VÉRIFIER : ' || sqlerrm);
    end;
  end loop;

  -- La lecture légitime doit rester ouverte.
  select count(*) into v_rows from public.cabinet_clients where id = u.fiche_id;
  insert into lockdown_results values (8, 'Lire ses propres fiches',
    case when v_rows = 1 then 'OK' else 'ÉCHEC : fiche illisible' end);

  perform set_config('role', 'postgres', true);
end $$;

select * from lockdown_results order by n;
rollback;
