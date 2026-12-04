-- La versión del reparto sube también cuando cambia quiénes están (alguien se suma, sale o vuelve):
-- un reparto abierto de antes da `stale` y la pantalla muestra la lista nueva.
create trigger members_split_version_on_join
  after insert on public.household_members
  for each row execute function private.bump_split_version();

create trigger members_split_version_on_status
  after update of status on public.household_members
  for each row when (old.status is distinct from new.status)
  execute function private.bump_split_version();
