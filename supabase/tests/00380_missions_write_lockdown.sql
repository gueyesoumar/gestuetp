-- Contrôle de la migration 00380, à lancer dans l'éditeur SQL de l'environnement de TEST.
-- Tout s'exécute dans une transaction ANNULÉE à la fin : aucune donnée n'est conservée.
-- Résultat attendu : une ligne « OK » par scénario dans le tableau final.
begin;

create temp table lockdown_results (n int, scenario text, result text) on commit drop;
grant all on lockdown_results to authenticated;

do $$
declare
  u record; m record; t record; v_rows int;
begin
  -- Un membre et une mission de son cabinet dont il n'est ni chef ni associé. De préférence sans
  -- can_assign_team, mais tous les scénarios doivent être refusés même avec cette permission.
  select us.id, us.auth_id, us.organization_id into u
  from public.users us
  join public.missions mi on mi.cabinet_id = us.organization_id
   and mi.lead_auditor_id is distinct from us.id and mi.associate_id is distinct from us.id
  where us.is_active and us.role <> 'client' and us.auth_id is not null
  order by public.user_has_cabinet_permission(us.id, 'can_assign_team')
  limit 1;
  if u.id is null then
    insert into lockdown_results values (0, 'Préparation', 'ÉCHEC : aucun membre hors chef et associé avec une mission');
    return;
  end if;
  select * into m from public.missions
  where cabinet_id = u.organization_id
    and lead_auditor_id is distinct from u.id and associate_id is distinct from u.id limit 1;

  perform set_config('request.jwt.claims',
    json_build_object('sub', u.auth_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);

  for t in select * from (values
    (1, 'Créer une mission visant une organisation', format(
      'insert into public.missions (cabinet_id, client_id, framework_id, name, lead_auditor_id) values (%L, %L, %L, %L, %L)',
      u.organization_id, m.client_id, m.framework_id, 'test 00380', u.id)),
    (2, 'Se nommer chef de mission', format('update public.missions set lead_auditor_id = %L where id = %L', u.id, m.id)),
    (3, 'Marquer une mission comme démo', format('update public.missions set is_demo = true, demo_owner_id = %L where id = %L', u.id, m.id)),
    (4, 'Changer le statut', format('update public.missions set status = %L where id = %L',
      case when m.status = 'initialization' then 'scoping' else 'initialization' end, m.id)),
    (5, 'Désactiver une mission', format('update public.missions set is_active = false where id = %L', m.id)),
    (6, 'Changer de cabinet', format('update public.missions set cabinet_id = client_id where id = %L', m.id)),
    (7, 'Écrire la conclusion', format('update public.missions set audit_conclusion = %L where id = %L', 'conformant', m.id)),
    (8, 'Supprimer une mission', format('delete from public.missions where id = %L', m.id))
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

  perform set_config('role', 'postgres', true);
end $$;

select * from lockdown_results order by n;
rollback;
