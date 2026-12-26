-- Retour arrière de 00393 : revient à l'état laissé par 00148 et 00153, celui de la production.
-- Les points 1, 3 et 4 y étaient déjà en place : seule la règle des transitions redevient plus stricte.
create or replace function public.missions_status_transition_guard()
returns trigger
language plpgsql
as $$
declare o int; n int;
  idx constant text[] := array['initialization','scoping','planning','fieldwork','internal_review','client_review','closure'];
  fwd constant text[] := array[
    'initialization->scoping','scoping->planning','planning->fieldwork',
    'fieldwork->internal_review','internal_review->client_review',
    'internal_review->closure','client_review->closure'
  ];
begin
  if new.status = old.status then return new; end if;
  o := array_position(idx, old.status::text);
  n := array_position(idx, new.status::text);
  if o is null or n is null then
    raise exception 'Statut de mission invalide : % -> %', old.status, new.status;
  end if;
  if n < o then return new; end if; -- retour arrière (reprise/réouverture) autorisé
  if (old.status::text || '->' || new.status::text) = any(fwd) then return new; end if;
  raise exception 'Transition de mission interdite (saut d''étape) : % -> %', old.status, new.status;
end $$;
