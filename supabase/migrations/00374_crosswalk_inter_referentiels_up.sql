-- Migration 00374 : correspondances inter-référentiels (L0 de la reprise des missions)
--
-- Objet : densifier public.control_mappings pour que la reprise via crosswalk (L2)
-- et l'écran « Référentiels de l'entité » disposent de liens fiables :
--   (a) PSSI-ES (…017)  → ISO 27001 (…010), extrait du guidance « Mapping ISO 27001 : A.x.y »
--   (b) Audit SI (…014) → ISO 27001, COBIT (…012) et ITIL (…013), extrait du guidance « Mapping : … »
--   (c) NIST CSF (…011) ↔ ISO 27001 : enrichissement curé (les 14 paires du seed restent intactes)
-- + fonction get_control_mappings_among(uuid[]) : lecture ciblée côté client, remplace la lecture
--   intégrale de la table (tronquée silencieusement au-delà de 1000 lignes par PostgREST).
--
-- Chaque ligne insérée porte le préfixe de note « [crosswalk 00374] » : le down ne retire qu'elles.
-- Les paires déjà présentes (dans un sens ou dans l'autre) ne sont jamais dupliquées ni modifiées.
-- Si un référentiel n'est pas présent sur l'instance (seed non joué), le bloc correspondant n'insère rien.
--
-- Effet de bord : le trigger trg_inherit_control_dimension (00159) donne aux contrôles sans
-- dimension celle du contrôle relié (equivalent/partial). Les contrôles concernés sont tracés
-- dans public.crosswalk_00374_inherited pour que le down les remette exactement à NULL.

-- ---------------------------------------------------------------------------
-- 0. Traçabilité des dimensions héritées
-- ---------------------------------------------------------------------------
create table public.crosswalk_00374_inherited (
  control_id uuid primary key references public.controls(id) on delete cascade
);
comment on table public.crosswalk_00374_inherited is
  'Technique (migration 00374) : contrôles dont la dimension a été héritée via le crosswalk, pour un rollback exact. Aucun accès client.';
alter table public.crosswalk_00374_inherited enable row level security;
-- Aucune policy : table lisible uniquement par service_role.

create temporary table _dimless as
  select id from public.controls where dimension is null;

-- ---------------------------------------------------------------------------
-- (a) PSSI-ES → ISO 27001 (guidance)
-- ---------------------------------------------------------------------------
insert into public.control_mappings (source_control_id, target_control_id, relationship, notes)
select distinct src.id, iso.id, 'partial', '[crosswalk 00374] PSSI-ES ↔ ISO 27001:2022'
from public.controls src
join public.domains d on d.id = src.domain_id
cross join lateral regexp_matches(src.guidance, 'A\.[5-8]\.[0-9]+', 'g') as m(code)
join public.controls iso on iso.code = m.code[1]
join public.domains iso_d on iso_d.id = iso.domain_id
where d.framework_id = '00000000-0000-0000-0000-000000000017'
  and iso_d.framework_id = '00000000-0000-0000-0000-000000000010'
  and not exists (
    select 1 from public.control_mappings r
    where r.source_control_id = iso.id and r.target_control_id = src.id
  )
on conflict (source_control_id, target_control_id) do nothing;

-- ---------------------------------------------------------------------------
-- (b) Audit SI → ISO 27001 / COBIT 2019 / ITIL 4 (guidance)
-- ---------------------------------------------------------------------------
insert into public.control_mappings (source_control_id, target_control_id, relationship, notes)
select distinct src.id, tgt.id, 'partial', '[crosswalk 00374] Audit SI ↔ ' || x.label
from public.controls src
join public.domains d on d.id = src.domain_id
cross join (values
  ('00000000-0000-0000-0000-000000000010'::uuid, 'A\.[5-8]\.[0-9]+', 'ISO 27001:2022'),
  ('00000000-0000-0000-0000-000000000012'::uuid, '\m(?:EDM|APO|BAI|DSS|MEA)[0-9]{2}\M', 'COBIT 2019'),
  ('00000000-0000-0000-0000-000000000013'::uuid, '\m(?:GMP|SMP|TMP)\.[0-9]{2}\M', 'ITIL 4')
) as x(framework_id, pattern, label)
cross join lateral regexp_matches(src.guidance, x.pattern, 'g') as m(code)
join public.controls tgt on tgt.code = m.code[1]
join public.domains tgt_d on tgt_d.id = tgt.domain_id and tgt_d.framework_id = x.framework_id
where d.framework_id = '00000000-0000-0000-0000-000000000014'
  and not exists (
    select 1 from public.control_mappings r
    where r.source_control_id = tgt.id and r.target_control_id = src.id
  )
on conflict (source_control_id, target_control_id) do nothing;

-- ---------------------------------------------------------------------------
-- (c) NIST CSF 2.0 ↔ ISO 27001 : enrichissement curé
-- ---------------------------------------------------------------------------
insert into public.control_mappings (source_control_id, target_control_id, relationship, notes)
select iso.id, nist.id, p.relationship, '[crosswalk 00374] ISO 27001:2022 ↔ NIST CSF 2.0'
from (values
  ('A.5.31', 'GV.OC', 'related'),
  ('A.5.3',  'GV.RR', 'partial'), ('A.5.4',  'GV.RR', 'partial'),
  ('A.5.35', 'GV.OV', 'partial'), ('A.5.36', 'GV.OV', 'partial'),
  ('A.5.20', 'GV.SC', 'partial'), ('A.5.21', 'GV.SC', 'partial'),
  ('A.5.22', 'GV.SC', 'partial'), ('A.5.23', 'GV.SC', 'partial'),
  ('A.5.10', 'ID.AM', 'partial'), ('A.5.12', 'ID.AM', 'related'),
  ('A.5.7',  'ID.RA', 'partial'),
  ('A.5.27', 'ID.IM', 'partial'),
  ('A.5.16', 'PR.AA', 'partial'), ('A.5.17', 'PR.AA', 'partial'),
  ('A.5.18', 'PR.AA', 'partial'), ('A.8.2',  'PR.AA', 'partial'),
  ('A.8.3',  'PR.AA', 'partial'), ('A.7.2',  'PR.AA', 'related'),
  ('A.8.10', 'PR.DS', 'partial'), ('A.8.11', 'PR.DS', 'partial'),
  ('A.8.12', 'PR.DS', 'partial'), ('A.8.24', 'PR.DS', 'partial'),
  ('A.5.33', 'PR.DS', 'related'),
  ('A.8.9',  'PR.PS', 'partial'), ('A.8.19', 'PR.PS', 'partial'),
  ('A.8.7',  'PR.PS', 'partial'), ('A.8.25', 'PR.PS', 'partial'),
  ('A.8.15', 'PR.PS', 'related'),
  ('A.8.20', 'PR.IR', 'partial'), ('A.8.22', 'PR.IR', 'partial'),
  ('A.8.14', 'PR.IR', 'partial'), ('A.7.11', 'PR.IR', 'related'),
  ('A.8.6',  'PR.IR', 'related'),
  ('A.8.16', 'DE.CM', 'partial'), ('A.7.4',  'DE.CM', 'related'),
  ('A.5.25', 'DE.AE', 'partial'), ('A.8.16', 'DE.AE', 'related'),
  ('A.5.26', 'RS.MA', 'partial'),
  ('A.5.28', 'RS.AN', 'partial'), ('A.5.25', 'RS.AN', 'related'),
  ('A.5.5',  'RS.CO', 'related'),
  ('A.5.26', 'RS.MI', 'partial'),
  ('A.5.30', 'RC.RP', 'partial'),
  ('A.5.5',  'RC.CO', 'related')
) as p(iso_code, nist_code, relationship)
join public.controls iso on iso.code = p.iso_code
join public.domains iso_d on iso_d.id = iso.domain_id
  and iso_d.framework_id = '00000000-0000-0000-0000-000000000010'
join public.controls nist on nist.code = p.nist_code
join public.domains nist_d on nist_d.id = nist.domain_id
  and nist_d.framework_id = '00000000-0000-0000-0000-000000000011'
where not exists (
  select 1 from public.control_mappings r
  where r.source_control_id = nist.id and r.target_control_id = iso.id
)
on conflict (source_control_id, target_control_id) do nothing;

-- ---------------------------------------------------------------------------
-- Traçabilité : contrôles sans dimension avant, avec dimension héritée après
-- ---------------------------------------------------------------------------
insert into public.crosswalk_00374_inherited (control_id)
select c.id
from public.controls c
join _dimless dl on dl.id = c.id
where c.dimension is not null and c.dimension_source = 'inherited';

drop table _dimless;

-- ---------------------------------------------------------------------------
-- RPC : correspondances internes à un ensemble de contrôles
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER : la policy de control_mappings s'applique telle quelle.
-- Les identifiants passent dans le corps POST (pas de limite d'URL), le résultat
-- est borné par les contrôles demandés (pas de troncature à 1000 sur la table entière).
create or replace function public.get_control_mappings_among(p_control_ids uuid[])
returns table (
  source_control_id uuid,
  target_control_id uuid,
  relationship text,
  notes text
)
language sql
stable
security invoker
set search_path = public
as $$
  select m.source_control_id, m.target_control_id, m.relationship, m.notes
  from public.control_mappings m
  where m.source_control_id = any (p_control_ids)
    and m.target_control_id = any (p_control_ids);
$$;

comment on function public.get_control_mappings_among(uuid[]) is
  'Correspondances dont les deux extrémités appartiennent à l''ensemble de contrôles fourni (lecture ciblée, migration 00374).';

revoke all on function public.get_control_mappings_among(uuid[]) from public, anon;
grant execute on function public.get_control_mappings_among(uuid[]) to authenticated;
