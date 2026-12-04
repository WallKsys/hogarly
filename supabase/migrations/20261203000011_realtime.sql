-- Realtime: la base avisa "cambió la tabla X" en el canal privado del hogar.
-- No viaja ninguna columna de la fila: la app relee lo que corresponde con sus propios permisos.

create function private.notify_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  hh uuid;
begin
  if tg_table_name = 'households' then
    hh := coalesce(new.id, old.id);
  else
    hh := coalesce(new.household_id, old.household_id);
  end if;
  perform realtime.send(jsonb_build_object('table', tg_table_name), 'changed', 'hogar:' || hh, true);
  return null;
end $$;
revoke all on function private.notify_change() from public, anon, authenticated;

create trigger notify_change after insert or update or delete on public.households
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.household_members
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.household_invitations
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.billing_cycles
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.categories
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.payment_methods
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.payment_cards
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.card_statements
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.budget_configs
  for each row execute function private.notify_change();

-- Escuchar el tópico del hogar propio; nadie escribe en el canal desde la app.
create policy household_listens on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'hogar:' || (select private.my_household_id()));
