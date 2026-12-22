-- Droits entre collègues d'un même cabinet. À lancer sur l'environnement de TEST, jamais en production.
-- Tout s'exécute dans une transaction ANNULÉE à la fin : aucune donnée n'est conservée.
--
-- Des comptes fictifs rejoignent une mission existante, chacun avec un seul rôle. Chaque essai dit ce
-- qui est attendu : 'refus' (erreur 42501 ou aucune ligne touchée) ou 'permis' (au moins une ligne).
-- Les usages normaux sont testés aussi : tout refuser ne serait pas une réussite.
begin;
set local statement_timeout = '110s';
create temp table essais (n serial, qui text, quoi text, attendu text, sql text) on commit drop;
create temp table bilan (n int, qui text, quoi text, attendu text, obtenu text) on commit drop;
create temp table ids (cle text primary key, id uuid) on commit drop;

create function pg_temp.id(p text) returns uuid language sql as $f$ select id from ids where cle = p $f$;
-- Rappelée dans CHAQUE essai : l'annulation d'un bloc efface l'identité.
create function pg_temp.become(p_auth uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_auth, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  if auth.uid() is distinct from p_auth then raise exception 'Identité non appliquée'; end if;
  perform set_config('role', 'authenticated', true);
end $f$;

do $$
declare
  m record; a uuid[]; v_who text; v_auth uuid; v_user uuid; v_role uuid; v_contact uuid; v_org uuid;
begin
  -- Mission servant de décor : au moins trois évaluations.
  select mi.* into m from public.missions mi
    where (select count(*) from public.control_assessments ca where ca.mission_id = mi.id) >= 3
    order by mi.created_at limit 1;
  if m.id is null then raise exception 'Aucune mission avec trois évaluations'; end if;
  insert into ids values ('mission', m.id), ('cabinet', m.cabinet_id);

  foreach v_who in array array['auditeur', 'chef', 'affectation', 'approbateur'] loop
    v_auth := gen_random_uuid(); v_user := gen_random_uuid();
    insert into auth.users (id, email, aud, role) values (v_auth, v_auth || '@collegue.test', 'authenticated', 'authenticated');
    insert into public.users (id, auth_id, organization_id, email, first_name, last_name, role)
      values (v_user, v_auth, case v_who when 'approbateur' then m.client_id else m.cabinet_id end,
        v_auth || '@collegue.test', 'Test', v_who, case v_who when 'approbateur' then 'client' else 'auditor' end);
    insert into ids values (v_who, v_user), (v_who || '_auth', v_auth);
    if v_who <> 'approbateur' then
      insert into public.mission_members (mission_id, user_id, role) values (m.id, v_user, 'auditor');
    end if;
  end loop;
  update public.missions set lead_auditor_id = pg_temp.id('chef') where id = m.id;
  insert into public.platform_roles (organization_id, name, permissions)
    values (m.cabinet_id, 'Test ' || gen_random_uuid(), '{"can_assign_team": true}') returning id into v_role;
  insert into public.user_platform_roles (user_id, platform_role_id) values (pg_temp.id('affectation'), v_role);

  insert into public.client_portal_contacts (user_id, contact_name, email, client_org_id)
    values (pg_temp.id('approbateur'), 'Test', pg_temp.id('approbateur') || '@collegue.test', m.client_id) returning id into v_contact;
  insert into public.client_mission_access (contact_id, mission_id, permission, granted_by)
    values (v_contact, m.id, 'approver', pg_temp.id('chef'));
  insert into ids values ('contact', v_contact);
  insert into public.client_portal_contacts (contact_name, email, client_org_id)
    values ('Tiers', gen_random_uuid() || '@collegue.test', m.client_id) returning id into v_contact;
  insert into ids values ('contact_tiers', v_contact);

  select array_agg(id order by id) into a from (select id from public.control_assessments where mission_id = m.id order by id limit 3) x;
  update public.control_assessments set auditor_id = pg_temp.id('auditeur'), status = 'draft' where id = a[1];
  update public.control_assessments set auditor_id = pg_temp.id('auditeur'), status = 'submitted' where id = a[2];
  update public.control_assessments set auditor_id = pg_temp.id('chef'), status = 'draft' where id = a[3];
  insert into ids values ('brouillon', a[1]), ('soumis', a[2]), ('du_chef', a[3]);
  insert into public.assessment_validations (assessment_id, stage, decision, validated_by)
    values (a[2], 'auditor_submitted', 'approved', pg_temp.id('auditeur'));

  insert into public.org_quota_limits (organization_id, quota_key, limit_value) values (m.cabinet_id, 'test_acces', 1);
end $$;

insert into essais (qui, quoi, attendu, sql) values
  -- Auditeur affecté, sans permission
  ('auditeur', 'saisir ses travaux', 'permis', $q$update public.control_assessments set evidence_notes = 'x', observations = 'x', conformity_level = 'c' where id = pg_temp.id('brouillon')$q$),
  ('auditeur', 'approuver son propre contrôle', 'refus', $q$update public.control_assessments set status = 'approved' where id = pg_temp.id('brouillon')$q$),
  ('auditeur', 'soumettre sans passer par le serveur', 'refus', $q$update public.control_assessments set status = 'submitted' where id = pg_temp.id('brouillon')$q$),
  ('auditeur', 'réaffecter son contrôle', 'refus', $q$update public.control_assessments set auditor_id = pg_temp.id('chef') where id = pg_temp.id('brouillon')$q$),
  ('auditeur', 'justifier un écart sans passer par le serveur', 'refus', $q$update public.control_assessments set conformity_override_reason = 'x' where id = pg_temp.id('brouillon')$q$),
  ('auditeur', 'modifier un contrôle déjà soumis', 'refus', $q$update public.control_assessments set observations = 'x' where id = pg_temp.id('soumis')$q$),
  ('auditeur', 'modifier le contrôle d''un collègue', 'refus', $q$update public.control_assessments set observations = 'x' where id = pg_temp.id('du_chef')$q$),
  ('auditeur', 'supprimer une évaluation', 'refus', $q$delete from public.control_assessments where id = pg_temp.id('brouillon')$q$),
  ('auditeur', 'enregistrer une validation', 'refus', $q$insert into public.assessment_validations (assessment_id, stage, decision, validated_by) values (pg_temp.id('brouillon'), 'lead_review', 'approved', pg_temp.id('auditeur'))$q$),
  ('auditeur', 'ouvrir un accès portail', 'refus', $q$insert into public.client_mission_access (contact_id, mission_id, permission, granted_by) values (pg_temp.id('contact_tiers'), pg_temp.id('mission'), 'approver', pg_temp.id('auditeur'))$q$),
  ('auditeur', 'changer un rôle au portail', 'refus', $q$update public.client_mission_access set permission = 'viewer' where contact_id = pg_temp.id('contact')$q$),
  ('auditeur', 'retirer un accès portail', 'refus', $q$delete from public.client_mission_access where contact_id = pg_temp.id('contact')$q$),
  ('auditeur', 'lire les quotas du cabinet', 'permis', $q$select 1 from public.org_quota_limits where organization_id = pg_temp.id('cabinet')$q$),
  ('auditeur', 'modifier un quota', 'refus', $q$update public.org_quota_limits set limit_value = 999 where organization_id = pg_temp.id('cabinet')$q$),
  ('auditeur', 'supprimer un quota', 'refus', $q$delete from public.org_quota_limits where organization_id = pg_temp.id('cabinet')$q$),
  ('auditeur', 'ajouter un abonnement', 'refus', $q$insert into public.org_subscriptions (organization_id, product_key, status) values (pg_temp.id('cabinet'), 'test', 'active')$q$),
  ('auditeur', 'modifier un abonnement', 'refus', $q$update public.org_subscriptions set unit_price = 0 where organization_id = pg_temp.id('cabinet')$q$),
  -- Chef de mission
  ('chef', 'saisir ses propres travaux', 'permis', $q$update public.control_assessments set observations = 'x' where id = pg_temp.id('du_chef')$q$),
  ('chef', 'réécrire les travaux d''un auditeur', 'refus', $q$update public.control_assessments set observations = 'x' where id = pg_temp.id('soumis')$q$),
  ('chef', 'approuver sans passer par le serveur', 'refus', $q$update public.control_assessments set status = 'approved' where id = pg_temp.id('soumis')$q$),
  ('chef', 'effacer une validation', 'refus', $q$delete from public.assessment_validations where assessment_id = pg_temp.id('soumis')$q$),
  ('chef', 'changer un rôle au portail', 'permis', $q$update public.client_mission_access set permission = 'viewer' where contact_id = pg_temp.id('contact')$q$),
  ('chef', 'déplacer un accès vers un autre contact', 'refus', $q$update public.client_mission_access set contact_id = pg_temp.id('contact_tiers') where contact_id = pg_temp.id('contact')$q$),
  -- Membre ayant can_assign_team
  ('affectation', 'changer un rôle au portail', 'permis', $q$update public.client_mission_access set permission = 'contributor' where contact_id = pg_temp.id('contact')$q$),
  -- Client approbateur
  ('approbateur', 'enregistrer une validation', 'refus', $q$insert into public.assessment_validations (assessment_id, stage, decision, validated_by) values (pg_temp.id('soumis'), 'client_review', 'approved', pg_temp.id('approbateur'))$q$),
  ('approbateur', 'modifier une évaluation', 'refus', $q$update public.control_assessments set status = 'approved' where id = pg_temp.id('soumis')$q$),
  -- Serveur (Edge Functions)
  ('serveur', 'changer le statut', 'permis', $q$update public.control_assessments set status = 'approved' where id = pg_temp.id('soumis')$q$),
  ('serveur', 'enregistrer une validation', 'permis', $q$insert into public.assessment_validations (assessment_id, stage, decision, validated_by) values (pg_temp.id('soumis'), 'lead_review', 'approved', pg_temp.id('chef'))$q$),
  ('serveur', 'ouvrir un accès portail', 'permis', $q$insert into public.client_mission_access (contact_id, mission_id, permission, granted_by) values (pg_temp.id('contact_tiers'), pg_temp.id('mission'), 'viewer', pg_temp.id('chef'))$q$),
  ('serveur', 'modifier un quota', 'permis', $q$update public.org_quota_limits set limit_value = 2 where organization_id = pg_temp.id('cabinet')$q$);

grant select on ids to authenticated, service_role;

do $$
declare e record; v_n bigint; v_res text;
begin
  for e in select * from essais order by n loop
    v_n := 0; v_res := null;
    begin
      if e.qui = 'serveur' then perform set_config('role', 'service_role', true);
      else perform pg_temp.become(pg_temp.id(e.qui || '_auth')); end if;
      execute e.sql;
      get diagnostics v_n = row_count;
      raise exception using errcode = 'PRB00';
    exception
      when sqlstate 'PRB00' then v_res := case when v_n > 0 then 'permis' else 'refus' end;
      when insufficient_privilege then v_res := 'refus';
      when others then v_res := 'erreur ' || sqlstate || ' ' || left(sqlerrm, 120);
    end;
    insert into bilan values (e.n, e.qui, e.quoi, e.attendu, v_res);
  end loop;
end $$;

select case when attendu = obtenu then 'testé' else 'ÉCHEC collègue' end as resultat,
  qui || ' : ' || quoi as essai, 'attendu ' || attendu || ', obtenu ' || obtenu as detail
from bilan order by (attendu = obtenu), n;
rollback;
