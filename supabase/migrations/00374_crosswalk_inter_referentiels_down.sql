-- Migration 00374 : rollback des correspondances inter-référentiels

drop function if exists public.get_control_mappings_among(uuid[]);

-- Dimensions héritées via le crosswalk : retour exact à NULL.
update public.controls c
set dimension = null, dimension_source = null
from public.crosswalk_00374_inherited t
where t.control_id = c.id
  and c.dimension_source = 'inherited';

delete from public.control_mappings
where notes like '[crosswalk 00374]%';

drop table if exists public.crosswalk_00374_inherited;
