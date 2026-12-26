-- Migration 00388 : permissions de supervision
--
-- Tout membre d'une organisation de supervision pouvait émettre une mesure officielle ou traiter un incident.
--   can_issue_measures   : émettre, escalader et suivre les mesures
--   can_handle_incidents : traiter les incidents et les actions correctives manuelles
-- Le contrôle est fait par les Edge Functions issue-measure, declare-incident et manage-manual-action.

update public.platform_roles
set permissions = permissions || '{"can_issue_measures": true, "can_handle_incidents": true}'::jsonb
where coalesce((permissions->>'can_manage_roles')::boolean, false);

update public.platform_roles
set permissions = permissions || '{"can_handle_incidents": true}'::jsonb
where coalesce((permissions->>'can_be_lead')::boolean, false);
