-- Migration 00375 : rollback de la reprise de mission (L1)
-- Les documents déjà copiés restent dans leurs missions (preuves de plein droit) :
-- seul le lien de provenance disparaît.

drop function if exists public.get_reprise_candidates(uuid, uuid);

drop index if exists public.idx_documents_carried_from;
alter table public.documents drop column if exists carried_from_document_id;

alter table public.organizations drop column if exists reprise_max_age_months;

alter table public.missions drop column if exists reprise_mode;

drop trigger if exists trg_missions_closed_at on public.missions;
drop function if exists public.set_mission_closed_at();
alter table public.missions drop column if exists closed_at;

comment on column public.missions.review_of_mission_id is
  'Mission de contrôle précédente dont celle-ci est la revue périodique (n°18 Lot 3). NULL = mission ordinaire.';
