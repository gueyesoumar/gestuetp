-- Rollback 00388 : retire les permissions de supervision.
update public.platform_roles
set permissions = permissions - 'can_issue_measures' - 'can_handle_incidents'
where permissions ?| array['can_issue_measures', 'can_handle_incidents'];
