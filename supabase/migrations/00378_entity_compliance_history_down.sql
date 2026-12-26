-- Migration 00378 : rollback de l'historique de conformité d'une entité (L4)

drop function if exists public.get_entity_evidence(uuid);
drop function if exists public.get_entity_compliance(uuid);
drop function if exists public.can_view_entity_history();
