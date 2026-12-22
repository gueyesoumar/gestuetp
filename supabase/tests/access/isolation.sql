-- Cloisonnement entre organisations. À lancer sur l'environnement de TEST, jamais en production.
-- Tout s'exécute dans une transaction ANNULÉE à la fin : aucune donnée n'est conservée.
--
-- Principe : trois intrus sont créés, sans aucun lien avec les organisations existantes.
--   membre  : cabinet neuf, toutes les permissions et toutes les capacités ;
--   client  : contact du portail d'une organisation neuve ;
--   anonyme : visiteur sans compte.
-- Sur CHAQUE table de public, l'intrus tente de lire, modifier, supprimer et insérer des lignes
-- d'autrui. Une table ajoutée plus tard est donc testée sans modifier ce fichier.
-- Une table vide reçoit d'abord une ligne fictive rattachée à une organisation existante.
--
-- Résultat attendu : aucune ligne « ÉCHEC ». « NON TESTÉE » = aucune ligne à protéger n'a pu
-- être créée : à compléter, ce n'est pas une réussite.
begin;
set local statement_timeout = '110s';
create temp table probe (tbl text, intruder text, op text, n bigint, detail text) on commit drop;

-- Lectures volontairement ouvertes : contenu commun à toute la plateforme. commun = condition que
-- la ligne doit remplir ; prive = valeurs qui rendent une ligne privée, pour vérifier qu'elle ne sort pas.
create temp table expected_read (tbl text primary key, commun text, prive jsonb, raison text) on commit drop;
insert into expected_read values
  ('audit_topics', 'mission_id is null', '{"mission_id": "$mission", "framework_id": null}', 'thèmes standards'),
  ('control_checks', 'true', null, 'catalogue des contrôles automatiques'),
  ('control_check_links', 'true', null, 'lien entre référentiels et catalogue des contrôles automatiques'),
  ('control_mappings', 'true', null, 'correspondances entre référentiels'),
  ('controls', 'true', null, 'référentiels'), ('domains', 'true', null, 'référentiels'),
  ('frameworks', 'true', null, 'référentiels'),
  ('entitlement_gate_policy', 'true', null, 'réglage de la plateforme'),
  ('evidence_catalog', 'true', null, 'référentiels'), ('evidence_items', 'true', null, 'référentiels'),
  ('feature_flags', 'true', null, 'fonctionnalités de la plateforme'),
  ('finding_templates', 'org_id is null', null, 'modèles de la plateforme'),
  ('fx_rates', 'true', null, 'taux de change'),
  ('help_articles', 'is_published', '{"is_published": false}', 'aide en ligne, publique'),
  ('incident_notification_rules', 'true', null, 'délais réglementaires'),
  ('org_sectors', 'owner_org_id is null', '{"owner_org_id": "$org"}', 'secteurs standards'),
  ('plan_bundle_features', 'true', null, 'offre commerciale'), ('plan_features', 'true', null, 'offre commerciale'),
  ('plan_products', 'true', null, 'offre commerciale'), ('plan_quotas', 'true', null, 'offre commerciale'),
  ('plans', 'true', null, 'offre commerciale'), ('product_capability', 'true', null, 'offre commerciale'),
  ('product_features', 'true', null, 'offre commerciale'), ('products', 'true', null, 'offre commerciale'),
  ('platform_password_policy', 'true', null, 'règles de mot de passe'),
  ('probative_seals', 'true', null, 'scellés globaux, sans donnée d''organisation'),
  ('question_controls', 'true', null, 'référentiels'),
  ('questionnaire_templates', 'true', null, 'référentiels'), ('questions', 'true', null, 'référentiels'),
  ('regulatory_catalog', 'true', null, 'textes réglementaires'), ('risk_catalog', 'true', null, 'catalogue commun'),
  ('risk_scenario_templates', 'owner_org_id is null', '{"owner_org_id": "$org"}', 'modèles standards'),
  ('risk_scenario_template_nodes', 'template_id in (select id from public.risk_scenario_templates where owner_org_id is null)', null, 'modèles standards'),
  ('topic_controls', 'topic_id in (select id from public.audit_topics where mission_id is null)', null, 'thèmes standards'),
  ('objects', 'bucket_id in (''cabinet-branding'', ''client-branding'', ''organization-logos'', ''help-media'')', null, 'logos et médias publics');
grant select on expected_read to anon, authenticated;

-- Prend l'identité d'un intrus. À rappeler dans CHAQUE bloc : l'annulation d'un bloc efface l'identité.
create function pg_temp.become(p_who text, p_auth text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', case p_who when 'anonyme' then '{"role":"anon"}' else
    json_build_object('sub', p_auth, 'role', 'authenticated', 'aal', 'aal2')::text end, true);
  if p_who <> 'anonyme' and auth.uid() is distinct from p_auth::uuid then raise exception 'Identité non appliquée'; end if;
  perform set_config('role', case p_who when 'anonyme' then 'anon' else 'authenticated' end, true);
end $f$;

-- Ligne fictive : clés étrangères vers des lignes existantes, puis valeurs minimales plausibles.
create function pg_temp.fake_row(p_table regclass, p_over jsonb) returns jsonb language plpgsql as $f$
declare c record; v jsonb := '{}'; x text; ref record;
begin
  for c in select a.attname, a.attnum, a.attnotnull, a.atthasdef, a.atttypid, ty.typname, ty.typtype
    from pg_attribute a join pg_type ty on ty.oid = a.atttypid
    where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity = ''
  loop
    x := null;
    select k.confrelid::regclass t, fa.attname f into ref from pg_constraint k
      join pg_attribute fa on fa.attrelid = k.confrelid and fa.attnum = k.confkey[1]
      where k.contype = 'f' and k.conrelid = p_table and k.conkey = array[c.attnum] limit 1;
    if ref.t is not null then
      if ref.t = 'public.organizations'::regclass then x := p_over ->> '$org';
      elsif ref.t = 'public.missions'::regclass then x := p_over ->> '$mission';
      else execute format('select %I::text from %s limit 1', ref.f, ref.t) into x; end if;
    end if;
    if x is null and c.attnotnull and not c.atthasdef then
      select (regexp_match(pg_get_constraintdef(oid), '''([^'']+)''::text'))[1] into x from pg_constraint
        where contype = 'c' and conrelid = p_table and conkey @> array[c.attnum] limit 1;
      x := coalesce(x, case
        when c.typtype = 'e' then (select enumlabel from pg_enum where enumtypid = c.atttypid order by enumsortorder limit 1)
        when c.typname = 'uuid' then gen_random_uuid()::text
        when c.typname in ('int2', 'int4', 'int8', 'numeric', 'float8') then '1'
        when c.typname = 'bool' then 'false' when c.typname in ('date', 'timestamptz') then now()::text
        when c.typname in ('json', 'jsonb') then '{}' when c.typname like '\_%' then '{}' else 'test' end);
    end if;
    if x is not null then
      v := v || case when c.typname in ('json', 'jsonb') then jsonb_build_object(c.attname, x::jsonb) else jsonb_build_object(c.attname, x) end;
    end if;
  end loop;
  return v;
end $f$;

do $$
declare
  v_xid bigint;  -- toute ligne d'autrui a un xmin antérieur à celui des intrus
  v_victim uuid; v_mission uuid; v_vars jsonb; v_over jsonb; v_commun text;
  v_perms jsonb; v_org uuid; v_role uuid; v_user uuid; v_auth uuid;
  v_ids jsonb := '{}'; v_who text; t record; s jsonb;
  v_before bigint; v_after bigint; v_n bigint; v_cols text; v_col text; v_state text; v_msg text;
begin
  select id, client_id into v_mission, v_victim from public.missions order by created_at limit 1;
  v_vars := jsonb_build_object('$org', v_victim, '$mission', v_mission);

  -- Lignes fictives, sans déclencheurs ni contrôle des clés étrangères.
  for t in select c.oid, c.relname, e.prive from pg_class c left join expected_read e on e.tbl = c.relname
    where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace order by 2
  loop
    execute format('select count(*) from public.%I', t.relname) into v_n;
    continue when v_n > 0 and t.prive is null;
    begin
      execute 'set local session_replication_role = replica';
      if v_n > 0 then execute format('select to_jsonb(x) from public.%I x limit 1', t.relname) into s;
        s := s || jsonb_build_object('id', gen_random_uuid());
      else s := pg_temp.fake_row(t.oid, v_vars); end if;
      select coalesce(jsonb_object_agg(key, coalesce(v_vars -> (value #>> '{}'), value)), '{}') into v_over from jsonb_each(coalesce(t.prive, '{}'));
      s := s || v_over;
      if s ? 'slug' then s := s || jsonb_build_object('slug', gen_random_uuid()); end if;
      if s ? 'code' then s := s || jsonb_build_object('code', left(gen_random_uuid()::text, 8)); end if;
      select string_agg(quote_ident(attname), ', ') into v_cols from pg_attribute
        where attrelid = t.oid and attnum > 0 and not attisdropped and attgenerated = '' and s ? attname;
      execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)', t.relname, v_cols, v_cols, t.relname) using s;
      execute 'set local session_replication_role = origin';
    exception when others then
      insert into probe values (t.relname, '-', 'NON TESTÉE', 0, left(sqlerrm, 160));
    end;
  end loop;
  execute 'set local session_replication_role = origin';

  -- Toutes les permissions connues de la base, pour que seul le cloisonnement arrête l'intrus.
  select jsonb_object_agg(k, true) into v_perms
  from (select distinct jsonb_object_keys(permissions) k from public.platform_roles) x where k like 'can\_%';

  begin  -- sous-transaction : les lignes des intrus ont un xmin postérieur à celles d'autrui
  foreach v_who in array array['membre', 'client'] loop
    v_org := gen_random_uuid(); v_auth := gen_random_uuid(); v_user := gen_random_uuid(); v_role := gen_random_uuid();
    insert into public.organizations (id, name, slug, types)
      values (v_org, 'Intrus ' || v_who, 'intrus-' || v_org, case v_who when 'membre' then array['cabinet', 'group'] else array['client'] end);
    insert into auth.users (id, email, aud, role) values (v_auth, v_auth || '@intrus.test', 'authenticated', 'authenticated');
    insert into public.users (id, auth_id, organization_id, email, first_name, last_name, role)
      values (v_user, v_auth, v_org, v_auth || '@intrus.test', 'Intrus', v_who, case v_who when 'membre' then 'auditor' else 'client' end);
    if v_who = 'membre' then
      insert into public.platform_roles (id, organization_id, name, permissions) values (v_role, v_org, 'Tout', v_perms);
      insert into public.user_platform_roles (user_id, platform_role_id) values (v_user, v_role);
      insert into public.organization_capabilities (org_id, capability, status)
        select v_org, c, 'active' from unnest(enum_range(null::public.org_capability)) c on conflict do nothing;
    else
      insert into public.client_portal_contacts (user_id, contact_name, email, client_org_id)
        values (v_user, 'Intrus', v_auth || '@intrus.test', v_org);
    end if;
    v_ids := v_ids || jsonb_build_object(v_who, v_auth);
  end loop;
  select min(xmin::text::bigint) into v_xid from public.organizations where slug like 'intrus-%';
  exception when others then raise exception 'Création des intrus impossible : %', sqlerrm;
  end;

  for t in
    select c.oid, n.nspname, c.relname, format('%I.%I', n.nspname, c.relname) as q
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and (n.nspname = 'public' or (n.nspname, c.relname) = ('storage', 'objects'))
    order by 2, 3
  loop
    execute format('select count(*) from %s where xmin::text::bigint < %s', t.q, v_xid) into v_before;
    if v_before = 0 then continue; end if;
    insert into probe values (t.relname, '-', 'testée', v_before, null);
    select commun into v_commun from expected_read where tbl = t.relname;
    select string_agg(quote_ident(attname), ', ' order by attnum) into v_cols
      from pg_attribute where attrelid = t.oid and attnum > 0 and not attisdropped and attgenerated = '' and attidentity = '';
    -- Colonne sans contrainte de préférence : l'intrus peut modifier ses propres lignes, et une
    -- erreur de clé sur celles-ci masquerait l'essai sur les lignes d'autrui.
    select quote_ident(a.attname) into v_col from pg_attribute a
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity = ''
      order by exists (select 1 from pg_constraint k where a.attnum = any (k.conkey) and k.conrelid = t.oid)
            or exists (select 1 from pg_index i where i.indrelid = t.oid and i.indisunique and a.attnum = any (i.indkey)),
        a.attname <> 'updated_at', a.attname <> 'created_at', a.attnum limit 1;

    foreach v_who in array array['membre', 'client', 'anonyme'] loop
      -- Lecture
      v_n := 0; v_state := null;
      begin
        perform pg_temp.become(v_who, v_ids ->> v_who);
        execute format('select count(*) from %s where xmin::text::bigint < %s and not coalesce((%s), false)', t.q, v_xid, coalesce(v_commun, 'false')) into v_n;
        raise exception using errcode = 'PRB00';
      exception when sqlstate 'PRB00' then null;
        when others then v_n := 0; v_state := sqlstate || ' ' || sqlerrm;
      end;
      if v_n > 0 or (v_state is not null and v_state not like '42501%') then
        insert into probe values (t.relname, v_who, 'lecture', v_n, v_state);
      end if;
      continue when t.nspname <> 'public';

      -- Insertion d'une copie d'une ligne d'autrui : le refus attendu est 42501 (RLS ou droit).
      execute format('select to_jsonb(x) from %s x where xmin::text::bigint < %s limit 1', t.q, v_xid) into s;
      if s ? 'id' and (s ->> 'id') ~ '^[0-9a-f-]{36}$' then s := s || jsonb_build_object('id', gen_random_uuid()); end if;
      v_state := null; v_msg := null;
      begin
        perform pg_temp.become(v_who, v_ids ->> v_who);
        execute format('insert into %s (%s) select %s from jsonb_populate_record(null::%s, $1)', t.q, v_cols, v_cols, t.q) using s;
        raise exception using errcode = 'PRB00';
      exception when others then v_state := sqlstate; v_msg := left(sqlerrm, 120);
      end;
      if v_state <> '42501' then
        insert into probe values (t.relname, v_who, 'insertion', 1, case v_state when 'PRB00' then 'acceptée' else v_state || ' ' || v_msg end);
      end if;

      -- Modification puis suppression sans filtre : seule la règle d'écriture s'applique.
      -- On compte ensuite, avec les droits du propriétaire, les lignes d'autrui réellement touchées.
      for v_n in 1..2 loop
        v_state := null; v_msg := null; v_after := v_before;
        begin
          perform pg_temp.become(v_who, v_ids ->> v_who);
          if v_n = 1 then
            execute format('update %s set %s = (jsonb_populate_record(null::%s, $1)).%s', t.q, v_col, t.q, v_col) using s;
          else
            execute format('delete from %s', t.q);
          end if;
          perform set_config('role', 'none', true);
          execute format('select count(*) from %s where xmin::text::bigint < %s', t.q, v_xid) into v_after;
          raise exception using errcode = 'PRB00';
        exception when others then v_state := sqlstate; v_msg := left(sqlerrm, 120);
        end;
        if v_after < v_before or v_state not in ('PRB00', '42501') then
          insert into probe values (t.relname, v_who, case v_n when 1 then 'modification' else 'suppression' end,
            v_before - v_after, nullif(v_state, 'PRB00') || ' ' || v_msg);
        end if;
      end loop;
    end loop;
  end loop;
end $$;

select case when op in ('testée', 'NON TESTÉE') then op else 'ÉCHEC ' || op end as resultat,
  case when op = 'testée' then count(*)::text || ' tables' else max(tbl) end as table_visee,
  string_agg(intruder || ' : ' || n || coalesce(' [' || detail || ']', ''), ' ; ' order by intruder) filter (where op <> 'testée') as detail
from probe group by op, case when op = 'testée' then null else tbl end
order by (op = 'testée'), 1, 2;
rollback;
