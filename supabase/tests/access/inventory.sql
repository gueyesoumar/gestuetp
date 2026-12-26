-- Inventaire des protections de la base. Lecture seule : utilisable sur toute base.
-- Résultat attendu : aucune ligne « ÉCHEC ». Les lignes « À SUIVRE » sont des durcissements connus.
-- Une exception ne s'ajoute à une liste ci-dessous qu'avec sa raison.
begin read only;

with
-- Fonctions SECURITY DEFINER ouvertes au navigateur sans contrôle d'identité dans leur code.
fonctions_admises (nom, raison) as (values
  ('get_plan_contents', 'offre commerciale, contenu commun'),
  ('get_subsidiary_ids', 'utilisée par les écrans de groupe ; ne renvoie que des identifiants'),
  ('org_has_capability', 'indique seulement si un module est actif'),
  ('check_mission_quota', 'appelée par un déclencheur ; ne renvoie que des compteurs'),
  ('check_user_quota', 'appelée par un déclencheur ; ne renvoie que des compteurs')
),
-- Tables fermées à tous : RLS active sans aucune règle, lues seulement par le serveur.
tables_serveur (nom) as (values
  ('ai_usage_requests'), ('password_history'), ('password_setup_tokens'), ('risk_directive_evidence'), ('vendor_evidence')
),
buckets_publics (nom) as (values
  ('cabinet-branding'), ('client-branding'), ('organization-logos'), ('help-media')
),
tables as (
  select c.oid, c.relname::text nom, c.relrowsecurity rls,
    exists (select 1 from pg_policy p where p.polrelid = c.oid) a_des_regles
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
),
fonctions as (
  select p.oid, p.proname::text nom, p.proconfig,
    has_function_privilege('anon', p.oid, 'EXECUTE') anon,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') connecte,
    p.prosrc ~* 'auth\.uid|auth\.jwt|auth\.role|\mget_my_|is_platform_owner|is_client_role|has_cabinet_permission|_guard\(|can_supervise_org|can_access_' controle
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
    and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
),
constats (niveau, controle, objet) as (
  select 'ÉCHEC', 'Table sans RLS', nom from tables where not rls
  union all
  select 'ÉCHEC', 'Table sans aucune règle, non déclarée', nom from tables
    where rls and not a_des_regles and nom not in (select nom from tables_serveur)
  union all
  select 'ÉCHEC', 'Règle d''écriture ouverte à tous', c.relname || ' : ' || p.polname
    from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace and p.polpermissive and p.polcmd <> 'r'
      and not (p.polroles <@ (select array_agg(oid) from pg_roles where rolname in ('service_role', 'postgres')))
      and (pg_get_expr(p.polwithcheck, p.polrelid) = 'true'
        or (p.polcmd <> 'a' and pg_get_expr(p.polqual, p.polrelid) = 'true'))
  union all
  select 'ÉCHEC', 'Fonction ouverte sans contrôle d''identité', nom || case when anon then ' (sans compte)' else ' (connecté)' end
    from fonctions where (anon or connecte) and not controle and nom not in (select nom from fonctions_admises)
  union all
  select 'ÉCHEC', 'Fonction SECURITY DEFINER sans search_path', nom from fonctions
    where not coalesce(exists (select 1 from unnest(proconfig) x where x like 'search\_path=%'), false)
  union all
  select 'ÉCHEC', 'Vue qui contourne la RLS (security_invoker absent)', c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace
      and (c.relkind = 'm' or (c.relkind = 'v' and not coalesce(c.reloptions && array['security_invoker=true', 'security_invoker=on', 'security_invoker=1'], false)))
  union all
  select 'ÉCHEC', 'Espace de fichiers public non déclaré', id from storage.buckets
    where public and id not in (select nom from buckets_publics)
  union all
  select 'ÉCHEC', 'Prochaines fonctions ouvertes par défaut', d.defaclrole::regrole::text || ' vers ' || x.grantee::regrole::text
    from pg_default_acl d cross join aclexplode(d.defaclacl) x
    where d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'f' and d.defaclrole = 'postgres'::regrole
      and x.grantee in ('anon'::regrole, 'authenticated'::regrole)
  union all
  select 'À SUIVRE', 'Fonctions à droits élevés joignables sans compte', count(*)::text from fonctions where anon having count(*) > 0
)
select niveau, controle, objet from constats
union all
select 'INFO', 'Examiné', (select count(*) from tables) || ' tables, ' || (select count(*) from fonctions) || ' fonctions à droits élevés'
order by 1 desc, 2, 3;
rollback;
