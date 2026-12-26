-- Droits entre collègues d'un même cabinet. À lancer sur l'environnement de TEST, jamais en production.
-- Tout s'exécute dans une transaction ANNULÉE à la fin : aucune donnée n'est conservée.
--
-- Des comptes fictifs rejoignent une mission existante, chacun avec un seul rôle. Chaque essai dit ce
-- qui est attendu : 'refus' (erreur 42501 ou aucune ligne touchée) ou 'permis' (au moins une ligne).
-- Les usages normaux sont testés aussi : tout refuser ne serait pas une réussite.
begin;
set local statement_timeout = '110s';
-- Autorise les suppressions directes de fichiers : ce sont les règles d'accès qui sont testées.
set local storage.allow_delete_query = 'true';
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
  m record; a uuid[]; v_who text; v_auth uuid; v_user uuid; v_role uuid; v_contact uuid; v_org uuid; v_id uuid; v_ver uuid;
begin
  -- Mission servant de décor : au moins trois évaluations.
  select mi.* into m from public.missions mi
    where (select count(*) from public.control_assessments ca where ca.mission_id = mi.id) >= 3
    order by mi.created_at limit 1;
  if m.id is null then raise exception 'Aucune mission avec trois évaluations'; end if;
  insert into ids values ('mission', m.id), ('cabinet', m.cabinet_id);

  foreach v_who in array array['auditeur', 'chef', 'affectation', 'risques', 'redacteur', 'approbation', 'organisation', 'partant', 'approbateur'] loop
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

  -- Risques et politiques : une permission par compte ; deux approbateurs dans le cabinet.
  foreach v_who in array array['risques', 'redacteur', 'approbation', 'organisation'] loop
    insert into public.platform_roles (organization_id, name, permissions)
      values (m.cabinet_id, 'Test ' || gen_random_uuid(), jsonb_build_object(
        case v_who when 'risques' then 'can_manage_risks' when 'redacteur' then 'can_manage_policies'
          when 'organisation' then 'can_edit_organization' else 'can_approve_policies' end, true)
        || case v_who when 'risques' then '{"can_accept_risk": true}'::jsonb else '{}'::jsonb end)
      returning id into v_role;
    insert into public.user_platform_roles (user_id, platform_role_id) values (pg_temp.id(v_who), v_role);
  end loop;
  insert into public.user_platform_roles (user_id, platform_role_id) values (pg_temp.id('affectation'), v_role);

  -- « seul » : unique personne habilitée d'une autre organisation.
  v_org := gen_random_uuid(); v_auth := gen_random_uuid(); v_user := gen_random_uuid();
  insert into public.organizations (id, name, slug, types) values (v_org, 'Test seul', 'test-' || v_org, array['cabinet']);
  insert into auth.users (id, email, aud, role) values (v_auth, v_auth || '@collegue.test', 'authenticated', 'authenticated');
  insert into public.users (id, auth_id, organization_id, email, first_name, last_name, role)
    values (v_user, v_auth, v_org, v_auth || '@collegue.test', 'Test', 'seul', 'auditor');
  insert into public.platform_roles (organization_id, name, permissions)
    values (v_org, 'Test', '{"can_manage_policies": true, "can_approve_policies": true, "can_view_audit_trail": true}') returning id into v_role;
  insert into public.user_platform_roles (user_id, platform_role_id) values (v_user, v_role);
  insert into ids values ('seul', v_user), ('seul_auth', v_auth), ('org_seul', v_org);
  insert into public.organization_capabilities (org_id, capability, status)
    select o, c, 'active' from unnest(array[m.cabinet_id, v_org]) o, unnest(enum_range(null::public.org_capability)) c on conflict do nothing;

  foreach v_who in array array['risque', 'risque_revu', 'risque_accepte', 'risque_directive'] loop
    insert into public.risk_scenarios (organization_id, title, inherent_likelihood, inherent_impact)
      values (m.cabinet_id, 'Test ' || v_who, 2, 2) returning id into v_id;
    insert into ids values (v_who, v_id);
  end loop;
  insert into public.risk_reviews (organization_id, risk_scenario_id, decision) values (m.cabinet_id, pg_temp.id('risque_revu'), 'maintain');
  insert into public.risk_acceptances (organization_id, risk_scenario_id, residual_level) values (m.cabinet_id, pg_temp.id('risque_accepte'), 10);

  -- Directives du régulateur : une en attente, une vérifiée ; et une action interne.
  foreach v_who in array array['directive', 'directive_verifiee', 'action'] loop
    insert into public.risk_treatment_actions (organization_id, risk_scenario_id, description, due_date, origin, verification_status)
      values (m.cabinet_id, pg_temp.id('risque_directive'), 'Test', current_date,
        case v_who when 'action' then 'internal' else 'supervisor_directive' end,
        case v_who when 'directive_verifiee' then 'verified' else 'pending' end) returning id into v_id;
    insert into ids values (v_who, v_id);
  end loop;
  insert into public.audit_campaigns (organization_id, framework_id, name, period_label, period_start, period_end, status)
    values (m.cabinet_id, m.framework_id, 'Test', 'Test', current_date, current_date, 'active') returning id into v_id;
  insert into ids values ('campagne', v_id);
  insert into public.tenant_configs (organization_id, display_name) values (m.cabinet_id, 'Test') on conflict do nothing;

  foreach v_who in array array['pol_brouillon', 'pol_approbateur', 'pol_approuvee', 'pol_seul'] loop
    v_user := pg_temp.id(case v_who when 'pol_approbateur' then 'approbation' when 'pol_seul' then 'seul' else 'redacteur' end);
    v_org := case v_who when 'pol_seul' then pg_temp.id('org_seul') else m.cabinet_id end;
    insert into public.policies (organization_id, title, created_by) values (v_org, 'Test ' || v_who, v_user) returning id into v_id;
    insert into public.policy_versions (policy_id, organization_id, version_label, content, created_by, approved_at)
      values (v_id, v_org, 'v1', 'x', v_user, case v_who when 'pol_approuvee' then now() end) returning id into v_ver;
    update public.policies set current_version_id = v_ver, status = case v_who when 'pol_approuvee' then 'approved' else 'draft' end where id = v_id;
    insert into ids values (v_who, v_id), (v_who || '_v', v_ver);
  end loop;

  -- Risque d'une autre organisation.
  insert into public.risk_scenarios (organization_id, title, inherent_likelihood, inherent_impact)
    values (pg_temp.id('org_seul'), 'Test autrui', 2, 2) returning id into v_id;
  insert into ids values ('risque_autrui', v_id);

  -- Preuves : la mission ouverte, et une copie clôturée avec la même équipe et le même client.
  update public.missions set status = 'fieldwork' where id = m.id;
  v_id := gen_random_uuid();
  insert into public.missions (id, cabinet_id, client_id, framework_id, name, status, lead_auditor_id)
    values (v_id, m.cabinet_id, m.client_id, m.framework_id, 'Test clôturée', 'closure', pg_temp.id('chef'));
  insert into public.mission_members (mission_id, user_id, role) values (v_id, pg_temp.id('auditeur'), 'auditor') on conflict do nothing;
  insert into public.client_mission_access (contact_id, mission_id, permission, granted_by)
    values (pg_temp.id('contact'), v_id, 'approver', pg_temp.id('chef'));
  insert into ids values ('mission_close', v_id);
  foreach v_who in array array['mission', 'mission_close'] loop
    insert into public.documents (mission_id, uploaded_by, file_name, file_path)
      values (pg_temp.id(v_who), pg_temp.id('auditeur'), 'preuve', 'missions/' || pg_temp.id(v_who) || '/test-preuve') returning id into v_id;
    insert into ids values ('preuve_' || v_who, v_id);
    insert into storage.objects (bucket_id, name) values ('documents', 'missions/' || pg_temp.id(v_who) || '/test-preuve');
  end loop;

  -- Évaluation d'un auditeur qui quitte le cabinet, sur la mission clôturée.
  insert into public.control_assessments (mission_id, control_id, auditor_id, status)
    select pg_temp.id('mission_close'), control_id, pg_temp.id('partant'), 'approved' from public.control_assessments where id = a[1]
    returning id into v_id;
  insert into ids values ('evaluation_partant', v_id);
  -- Mission qui démarre, et fiche client du cabinet pour les logos.
  insert into public.missions (cabinet_id, client_id, framework_id, name, status, lead_auditor_id)
    values (m.cabinet_id, m.client_id, m.framework_id, 'Test démarrage', 'initialization', pg_temp.id('chef')) returning id into v_id;
  insert into ids values ('mission_debut', v_id);
  select id into v_id from public.cabinet_clients where cabinet_id = m.cabinet_id limit 1;
  if v_id is null then
    insert into public.cabinet_clients (cabinet_id, client_org_id) values (m.cabinet_id, m.client_id) returning id into v_id;
  end if;
  insert into ids values ('fiche_client', v_id);

  -- Fournisseur : le client de la mission, évalué par le cabinet. Une évaluation en cours, une remise.
  insert into public.organization_relationships (actor_org_id, target_org_id, nature, status)
    values (m.cabinet_id, m.client_id, 'supplier', 'active')
    on conflict do nothing;
  select id into v_ver from public.organization_relationships
    where actor_org_id = m.cabinet_id and target_org_id = m.client_id and nature = 'supplier' limit 1;
  foreach v_who in array array['self_assessment', 'soumise'] loop
    insert into public.vendor_assessment (relationship_id, framework_id, status) values (v_ver, m.framework_id, v_who) returning id into v_id;
    insert into ids values ('fournisseur_' || v_who, v_id);
    insert into storage.objects (bucket_id, name) values ('documents', 'vendor-assessments/' || v_id || '/x/test-preuve');
  end loop;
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
  -- Risques : lecture pour tous, écriture avec can_manage_risks
  ('auditeur', 'lire un risque', 'permis', $q$select 1 from public.risk_scenarios where id = pg_temp.id('risque')$q$),
  ('auditeur', 'créer un risque', 'refus', $q$insert into public.risk_scenarios (organization_id, title, inherent_likelihood, inherent_impact) values (pg_temp.id('cabinet'), 'x', 1, 1)$q$),
  ('auditeur', 'minorer un risque', 'refus', $q$update public.risk_scenarios set inherent_impact = 1 where id = pg_temp.id('risque')$q$),
  ('auditeur', 'supprimer un risque', 'refus', $q$delete from public.risk_scenarios where id = pg_temp.id('risque')$q$),
  ('auditeur', 'enregistrer une revue de risque', 'refus', $q$insert into public.risk_reviews (organization_id, risk_scenario_id, decision) values (pg_temp.id('cabinet'), pg_temp.id('risque'), 'close')$q$),
  ('auditeur', 'ajouter une action de traitement', 'refus', $q$insert into public.risk_treatment_actions (organization_id, risk_scenario_id, description) values (pg_temp.id('cabinet'), pg_temp.id('risque'), 'x')$q$),
  ('redacteur', 'modifier un risque', 'refus', $q$update public.risk_scenarios set inherent_impact = 1 where id = pg_temp.id('risque')$q$),
  ('risques', 'créer un risque', 'permis', $q$insert into public.risk_scenarios (organization_id, title, inherent_likelihood, inherent_impact) values (pg_temp.id('cabinet'), 'x', 1, 1)$q$),
  ('risques', 'modifier un risque', 'permis', $q$update public.risk_scenarios set inherent_impact = 3 where id = pg_temp.id('risque')$q$),
  ('risques', 'supprimer un risque sans historique', 'permis', $q$delete from public.risk_scenarios where id = pg_temp.id('risque')$q$),
  ('risques', 'supprimer un risque revu', 'refus', $q$delete from public.risk_scenarios where id = pg_temp.id('risque_revu')$q$),
  ('risques', 'supprimer un risque accepté', 'refus', $q$delete from public.risk_scenarios where id = pg_temp.id('risque_accepte')$q$),
  ('risques', 'effacer une revue', 'refus', $q$delete from public.risk_reviews where risk_scenario_id = pg_temp.id('risque_revu')$q$),
  ('risques', 'enregistrer une revue', 'permis', $q$insert into public.risk_reviews (organization_id, risk_scenario_id, decision) values (pg_temp.id('cabinet'), pg_temp.id('risque'), 'close')$q$),
  ('risques', 'ajouter un actif', 'permis', $q$insert into public.risk_assets (organization_id, name, category) values (pg_temp.id('cabinet'), 'x', 'data')$q$),
  ('risques', 'ajouter une cause', 'permis', $q$insert into public.risk_scenario_nodes (organization_id, risk_scenario_id, node_type, label) values (pg_temp.id('cabinet'), pg_temp.id('risque'), 'cause', 'x')$q$),
  ('risques', 'ajouter puis avancer une action', 'permis', $q$insert into public.risk_treatment_actions (organization_id, risk_scenario_id, description) values (pg_temp.id('cabinet'), pg_temp.id('risque'), 'x'); update public.risk_treatment_actions set status = 'done' where risk_scenario_id = pg_temp.id('risque')$q$),
  ('risques', 'lier une politique à un risque', 'permis', $q$insert into public.policy_risk_links (organization_id, policy_id, risk_scenario_id, kind) values (pg_temp.id('cabinet'), pg_temp.id('pol_brouillon'), pg_temp.id('risque'), 'preventive')$q$),
  -- Directives du régulateur : exécutées, jamais réécrites
  ('risques', 'avancer une directive', 'permis', $q$update public.risk_treatment_actions set status = 'in_progress', owner_user_id = pg_temp.id('risques') where id = pg_temp.id('directive')$q$),
  ('risques', 'réécrire une directive', 'refus', $q$update public.risk_treatment_actions set description = 'y' where id = pg_temp.id('directive')$q$),
  ('risques', 'repousser l''échéance d''une directive', 'refus', $q$update public.risk_treatment_actions set due_date = current_date + 90 where id = pg_temp.id('directive')$q$),
  ('risques', 'rattacher une directive à un autre risque', 'refus', $q$update public.risk_treatment_actions set risk_scenario_id = pg_temp.id('risque') where id = pg_temp.id('directive')$q$),
  ('risques', 'annuler une directive', 'refus', $q$update public.risk_treatment_actions set status = 'cancelled' where id = pg_temp.id('directive')$q$),
  ('risques', 'vérifier soi-même une directive', 'refus', $q$update public.risk_treatment_actions set verification_status = 'verified' where id = pg_temp.id('directive')$q$),
  ('risques', 'transformer une directive en action interne', 'refus', $q$update public.risk_treatment_actions set origin = 'internal' where id = pg_temp.id('directive')$q$),
  ('risques', 'rouvrir une directive vérifiée', 'refus', $q$update public.risk_treatment_actions set status = 'in_progress' where id = pg_temp.id('directive_verifiee')$q$),
  ('risques', 'supprimer une directive', 'refus', $q$delete from public.risk_treatment_actions where id = pg_temp.id('directive')$q$),
  ('risques', 'supprimer un risque portant une directive', 'refus', $q$delete from public.risk_scenarios where id = pg_temp.id('risque_directive')$q$),
  ('risques', 'créer une fausse directive', 'refus', $q$insert into public.risk_treatment_actions (organization_id, risk_scenario_id, description, origin) values (pg_temp.id('cabinet'), pg_temp.id('risque'), 'x', 'supervisor_directive')$q$),
  ('risques', 'réécrire une action interne', 'permis', $q$update public.risk_treatment_actions set description = 'y', due_date = current_date + 9 where id = pg_temp.id('action')$q$),
  ('risques', 'supprimer une action interne', 'permis', $q$delete from public.risk_treatment_actions where id = pg_temp.id('action')$q$),
  -- Campagnes et configuration de l'organisation
  ('auditeur', 'lire une campagne', 'permis', $q$select 1 from public.audit_campaigns where id = pg_temp.id('campagne')$q$),
  ('auditeur', 'clore une campagne', 'refus', $q$update public.audit_campaigns set status = 'completed' where id = pg_temp.id('campagne')$q$),
  ('auditeur', 'supprimer une campagne', 'refus', $q$delete from public.audit_campaigns where id = pg_temp.id('campagne')$q$),
  ('auditeur', 'changer la marque du cabinet', 'refus', $q$update public.tenant_configs set display_name = 'y' where organization_id = pg_temp.id('cabinet')$q$),
  ('auditeur', 'modifier la fiche du cabinet', 'refus', $q$update public.organizations set city = 'y' where id = pg_temp.id('cabinet')$q$),
  ('organisation', 'modifier la fiche du cabinet', 'permis', $q$update public.organizations set name = 'y', slug = 'test-' || gen_random_uuid(), website = null, phone = 'y', address = 'y', city = 'y', country = 'y', registration_number = 'y', sector = null, description = 'y' where id = pg_temp.id('cabinet')$q$),
  ('organisation', 'changer d''offre', 'refus', $q$update public.organizations set plan_id = case when plan_id is null then gen_random_uuid() end where id = pg_temp.id('cabinet')$q$),
  ('organisation', 's''accorder une remise', 'refus', $q$update public.organizations set discount_pct = 90 where id = pg_temp.id('cabinet')$q$),
  ('organisation', 'changer le réglage IA', 'refus', $q$update public.organizations set ai_analysis_enabled = not ai_analysis_enabled where id = pg_temp.id('cabinet')$q$),
  ('serveur', 'clore une campagne', 'permis', $q$update public.audit_campaigns set status = 'completed' where id = pg_temp.id('campagne')$q$),
  ('serveur', 'changer l''offre', 'permis', $q$update public.organizations set discount_pct = 5 where id = pg_temp.id('cabinet')$q$),
  -- Politiques : rédiger et approuver sont deux permissions
  ('auditeur', 'lire une politique', 'permis', $q$select 1 from public.policies where id = pg_temp.id('pol_brouillon')$q$),
  ('auditeur', 'attester sa lecture', 'permis', $q$insert into public.policy_acknowledgements (organization_id, policy_id, policy_version_id, user_id) values (pg_temp.id('cabinet'), pg_temp.id('pol_approuvee'), pg_temp.id('pol_approuvee_v'), pg_temp.id('auditeur'))$q$),
  ('auditeur', 'créer une politique', 'refus', $q$insert into public.policies (organization_id, title) values (pg_temp.id('cabinet'), 'x')$q$),
  ('auditeur', 'approuver une politique', 'refus', $q$update public.policies set status = 'approved' where id = pg_temp.id('pol_brouillon')$q$),
  ('auditeur', 'supprimer une politique', 'refus', $q$delete from public.policies where id = pg_temp.id('pol_brouillon')$q$),
  ('auditeur', 'déposer un fichier de politique', 'refus', $q$insert into storage.objects (bucket_id, name) values ('policy-documents', pg_temp.id('cabinet') || '/x/test')$q$),
  ('redacteur', 'déposer un fichier de politique', 'permis', $q$insert into storage.objects (bucket_id, name) values ('policy-documents', pg_temp.id('cabinet') || '/x/test')$q$),
  ('redacteur', 'créer une politique', 'permis', $q$insert into public.policies (organization_id, title) values (pg_temp.id('cabinet'), 'x')$q$),
  ('redacteur', 'créer une politique déjà approuvée', 'refus', $q$insert into public.policies (organization_id, title, status) values (pg_temp.id('cabinet'), 'x', 'approved')$q$),
  ('redacteur', 'réécrire son brouillon', 'permis', $q$update public.policy_versions set content = 'y' where id = pg_temp.id('pol_brouillon_v')$q$),
  ('redacteur', 'mettre en relecture', 'permis', $q$update public.policies set status = 'in_review' where id = pg_temp.id('pol_brouillon')$q$),
  ('redacteur', 'approuver une politique', 'refus', $q$update public.policies set status = 'approved' where id = pg_temp.id('pol_brouillon')$q$),
  ('redacteur', 'publier sans approbation', 'refus', $q$update public.policies set status = 'published' where id = pg_temp.id('pol_brouillon')$q$),
  ('redacteur', 'sceller une version', 'refus', $q$update public.policy_versions set approved_at = now(), approved_by = pg_temp.id('approbation') where id = pg_temp.id('pol_brouillon_v')$q$),
  ('redacteur', 'réécrire un texte approuvé', 'refus', $q$update public.policy_versions set content = 'y' where id = pg_temp.id('pol_approuvee_v')$q$),
  ('redacteur', 'remplacer la version d''une politique approuvée', 'refus', $q$update public.policies set current_version_id = null where id = pg_temp.id('pol_approuvee')$q$),
  ('redacteur', 'publier une politique approuvée', 'permis', $q$update public.policies set status = 'published' where id = pg_temp.id('pol_approuvee')$q$),
  ('redacteur', 'supprimer une politique', 'permis', $q$delete from public.policies where id = pg_temp.id('pol_approuvee')$q$),
  ('redacteur', 'attester l''application', 'refus', $q$insert into public.policy_effectiveness_attestations (organization_id, policy_id, status) values (pg_temp.id('cabinet'), pg_temp.id('pol_approuvee'), 'applied')$q$),
  ('approbation', 'approuver la politique d''un collègue', 'permis', $q$update public.policies set status = 'approved' where id = pg_temp.id('pol_brouillon'); select 1 from public.policy_versions where id = pg_temp.id('pol_brouillon_v') and approved_by = pg_temp.id('approbation')$q$),
  ('approbation', 'approuver sa propre politique', 'refus', $q$update public.policies set status = 'approved' where id = pg_temp.id('pol_approbateur')$q$),
  ('approbation', 'réécrire le texte à approuver', 'refus', $q$update public.policy_versions set content = 'y' where id = pg_temp.id('pol_brouillon_v')$q$),
  ('approbation', 'renommer une politique', 'refus', $q$update public.policies set title = 'y' where id = pg_temp.id('pol_brouillon')$q$),
  ('approbation', 'attester l''application', 'permis', $q$insert into public.policy_effectiveness_attestations (organization_id, policy_id, status) values (pg_temp.id('cabinet'), pg_temp.id('pol_approuvee'), 'applied'); update public.policies set next_review_at = current_date where id = pg_temp.id('pol_approuvee')$q$),
  ('approbation', 'effacer une attestation', 'refus', $q$delete from public.policy_effectiveness_attestations$q$),
  ('seul', 'approuver sa propre politique, avec trace', 'permis', $q$update public.policies set status = 'approved' where id = pg_temp.id('pol_seul'); select 1 from public.activity_log where action = 'policy.self_approved' and target_id = pg_temp.id('pol_seul')$q$),
  -- Risque d'une autre organisation : jamais atteint depuis la sienne
  ('risques', 'enregistrer une revue sur le risque d''autrui', 'refus', $q$insert into public.risk_reviews (organization_id, risk_scenario_id, decision) values (pg_temp.id('cabinet'), pg_temp.id('risque_autrui'), 'close')$q$),
  ('risques', 'accepter un risque', 'permis', $q$insert into public.risk_acceptances (organization_id, risk_scenario_id, residual_level) values (pg_temp.id('cabinet'), pg_temp.id('risque'), 10)$q$),
  ('risques', 'accepter le risque d''autrui', 'refus', $q$insert into public.risk_acceptances (organization_id, risk_scenario_id, residual_level) values (pg_temp.id('cabinet'), pg_temp.id('risque_autrui'), 10)$q$),
  ('risques', 'ajouter une action au risque d''autrui', 'refus', $q$insert into public.risk_treatment_actions (organization_id, risk_scenario_id, description) values (pg_temp.id('cabinet'), pg_temp.id('risque_autrui'), 'x')$q$),
  ('risques', 'déplacer une action vers le risque d''autrui', 'refus', $q$update public.risk_treatment_actions set risk_scenario_id = pg_temp.id('risque_autrui') where id = pg_temp.id('action')$q$),
  ('risques', 'ajouter une cause au risque d''autrui', 'refus', $q$insert into public.risk_scenario_nodes (organization_id, risk_scenario_id, node_type, label) values (pg_temp.id('cabinet'), pg_temp.id('risque_autrui'), 'cause', 'x')$q$),
  ('risques', 'lier une politique au risque d''autrui', 'refus', $q$insert into public.policy_risk_links (organization_id, policy_id, risk_scenario_id, kind) values (pg_temp.id('cabinet'), pg_temp.id('pol_brouillon'), pg_temp.id('risque_autrui'), 'preventive')$q$),
  -- Preuves : l'équipe supprime jusqu'à la clôture, le client jamais, personne ne remplace
  ('auditeur', 'lire une preuve', 'permis', $q$select 1 from storage.objects where name = 'missions/' || pg_temp.id('mission') || '/test-preuve'$q$),
  ('auditeur', 'supprimer un document', 'permis', $q$delete from public.documents where id = pg_temp.id('preuve_mission')$q$),
  ('auditeur', 'supprimer un fichier', 'permis', $q$delete from storage.objects where name = 'missions/' || pg_temp.id('mission') || '/test-preuve'$q$),
  ('auditeur', 'remplacer un fichier', 'refus', $q$update storage.objects set metadata = '{}' where name = 'missions/' || pg_temp.id('mission') || '/test-preuve'$q$),
  ('auditeur', 'déposer un fichier', 'permis', $q$insert into storage.objects (bucket_id, name) values ('documents', 'missions/' || pg_temp.id('mission') || '/test-ajout')$q$),
  ('auditeur', 'enregistrer un document', 'permis', $q$insert into public.documents (mission_id, uploaded_by, file_name, file_path) values (pg_temp.id('mission'), pg_temp.id('auditeur'), 'x', 'x')$q$),
  ('approbateur', 'lire une preuve', 'permis', $q$select 1 from storage.objects where name = 'missions/' || pg_temp.id('mission') || '/test-preuve'$q$),
  ('approbateur', 'supprimer un document', 'refus', $q$delete from public.documents where id = pg_temp.id('preuve_mission')$q$),
  ('approbateur', 'supprimer un fichier', 'refus', $q$delete from storage.objects where name = 'missions/' || pg_temp.id('mission') || '/test-preuve'$q$),
  ('approbateur', 'remplacer un fichier', 'refus', $q$update storage.objects set metadata = '{}' where name = 'missions/' || pg_temp.id('mission') || '/test-preuve'$q$),
  ('approbateur', 'déposer un fichier', 'permis', $q$insert into storage.objects (bucket_id, name) values ('documents', 'missions/' || pg_temp.id('mission') || '/test-ajout')$q$),
  ('approbateur', 'enregistrer un document', 'permis', $q$insert into public.documents (mission_id, uploaded_by, file_name, file_path) values (pg_temp.id('mission'), pg_temp.id('approbateur'), 'x', 'x')$q$),
  ('auditeur', 'lire une preuve après la clôture', 'permis', $q$select 1 from storage.objects where name = 'missions/' || pg_temp.id('mission_close') || '/test-preuve'$q$),
  ('auditeur', 'supprimer un document après la clôture', 'refus', $q$delete from public.documents where id = pg_temp.id('preuve_mission_close')$q$),
  ('auditeur', 'supprimer un fichier après la clôture', 'refus', $q$delete from storage.objects where name = 'missions/' || pg_temp.id('mission_close') || '/test-preuve'$q$),
  ('auditeur', 'remplacer un fichier après la clôture', 'refus', $q$update storage.objects set metadata = '{}' where name = 'missions/' || pg_temp.id('mission_close') || '/test-preuve'$q$),
  ('auditeur', 'déposer un fichier après la clôture', 'refus', $q$insert into storage.objects (bucket_id, name) values ('documents', 'missions/' || pg_temp.id('mission_close') || '/test-ajout')$q$),
  ('auditeur', 'enregistrer un document après la clôture', 'refus', $q$insert into public.documents (mission_id, uploaded_by, file_name, file_path) values (pg_temp.id('mission_close'), pg_temp.id('auditeur'), 'x', 'x')$q$),
  ('approbateur', 'lire une preuve après la clôture', 'permis', $q$select 1 from storage.objects where name = 'missions/' || pg_temp.id('mission_close') || '/test-preuve'$q$),
  ('approbateur', 'supprimer un document après la clôture', 'refus', $q$delete from public.documents where id = pg_temp.id('preuve_mission_close')$q$),
  ('approbateur', 'supprimer un fichier après la clôture', 'refus', $q$delete from storage.objects where name = 'missions/' || pg_temp.id('mission_close') || '/test-preuve'$q$),
  ('approbateur', 'remplacer un fichier après la clôture', 'refus', $q$update storage.objects set metadata = '{}' where name = 'missions/' || pg_temp.id('mission_close') || '/test-preuve'$q$),
  ('approbateur', 'déposer un fichier après la clôture', 'refus', $q$insert into storage.objects (bucket_id, name) values ('documents', 'missions/' || pg_temp.id('mission_close') || '/test-ajout')$q$),
  ('approbateur', 'enregistrer un document après la clôture', 'refus', $q$insert into public.documents (mission_id, uploaded_by, file_name, file_path) values (pg_temp.id('mission_close'), pg_temp.id('approbateur'), 'x', 'x')$q$),
  ('auditeur', 'rattacher un document à une preuve attendue', 'permis', $q$update public.documents set evidence_item_id = null where id = pg_temp.id('preuve_mission')$q$),
  ('auditeur', 'rattacher un document après la clôture', 'refus', $q$update public.documents set evidence_item_id = null where id = pg_temp.id('preuve_mission_close')$q$),
  ('auditeur', 'pointer un document vers un autre fichier', 'refus', $q$update public.documents set file_path = 'y' where id = pg_temp.id('preuve_mission')$q$),
  ('approbateur', 'fournisseur : supprimer sa preuve pendant son auto-évaluation', 'permis', $q$delete from storage.objects where name = 'vendor-assessments/' || pg_temp.id('fournisseur_self_assessment') || '/x/test-preuve'$q$),
  ('approbateur', 'fournisseur : supprimer sa preuve après remise', 'refus', $q$delete from storage.objects where name = 'vendor-assessments/' || pg_temp.id('fournisseur_soumise') || '/x/test-preuve'$q$),
  -- Phases de mission et portail (00393)
  ('serveur', 'planifier une mission sans questionnaire', 'permis', $q$update public.missions set status = 'planning' where id = pg_temp.id('mission_debut')$q$),
  ('serveur', 'démarrer les travaux avant la fin de la planification', 'permis', $q$update public.missions set status = 'fieldwork' where id = pg_temp.id('mission_debut')$q$),
  ('serveur', 'passer en revue interne', 'permis', $q$update public.missions set status = 'internal_review' where id = pg_temp.id('mission')$q$),
  ('serveur', 'clôturer sans revue', 'refus', $q$update public.missions set status = 'closure' where id = pg_temp.id('mission')$q$),
  ('serveur', 'envoyer au client sans revue interne', 'refus', $q$update public.missions set status = 'client_review' where id = pg_temp.id('mission')$q$),
  ('serveur', 'rouvrir une mission clôturée', 'permis', $q$update public.missions set status = 'fieldwork' where id = pg_temp.id('mission_close')$q$),
  ('serveur', 'placer une démonstration dans sa phase', 'permis', $q$update public.missions set status = 'closure', is_demo = true where id = pg_temp.id('mission_debut')$q$),
  ('chef', 'clôturer sans passer par le serveur', 'refus', $q$update public.missions set status = 'closure' where id = pg_temp.id('mission')$q$),
  ('approbateur', 'lire une évaluation pendant les travaux', 'refus', $q$select 1 from public.control_assessments where id = pg_temp.id('soumis')$q$),
  ('approbateur', 'lire une évaluation après la clôture', 'permis', $q$select 1 from public.control_assessments where id = pg_temp.id('evaluation_partant')$q$),
  ('serveur', 'supprimer un auditeur sans perdre ses évaluations', 'permis', $q$delete from public.users where id = pg_temp.id('partant'); select 1 from public.control_assessments where id = pg_temp.id('evaluation_partant') and auditor_id is null$q$),
  ('auditeur', 'déposer le logo d''un client de son cabinet', 'permis', $q$insert into storage.objects (bucket_id, name) values ('client-branding', 'client-logos/' || pg_temp.id('fiche_client') || '/test')$q$),
  ('seul', 'déposer le logo du client d''un autre cabinet', 'refus', $q$insert into storage.objects (bucket_id, name) values ('client-branding', 'client-logos/' || pg_temp.id('fiche_client') || '/test')$q$),
  -- Serveur (Edge Functions)
  ('serveur', 'supprimer un risque revu', 'permis', $q$delete from public.risk_scenarios where id = pg_temp.id('risque_revu')$q$),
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
      when insufficient_privilege or sqlstate 'P0001' then v_res := 'refus';
      when others then v_res := 'erreur ' || sqlstate || ' ' || left(sqlerrm, 120);
    end;
    insert into bilan values (e.n, e.qui, e.quoi, e.attendu, v_res);
  end loop;
end $$;

select case when attendu = obtenu then 'testé' else 'ÉCHEC collègue' end as resultat,
  qui || ' : ' || quoi as essai, 'attendu ' || attendu || ', obtenu ' || obtenu as detail
from bilan order by (attendu = obtenu), n;
rollback;
