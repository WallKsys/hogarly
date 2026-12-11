-- Fijos (fase 3b, entrega 3). Las tablas y su lectura (RLS) ya existían; esta migración agrega la
-- versión del fijo (ediciones a la vez), lo que escribe `api` y el aviso por Realtime. Las ocurrencias
-- las crea `api` al guardar y al sincronizar (sin tarea diaria). No crea tablas ni secuencias.

-- ---------------------------------------------------------------------------
-- Versión: la sube la base cuando cambia el fijo o cuando se reemplazan sus partes (se borran y se
-- vuelven a escribir, así que alcanza con mirar los borrados).
-- ---------------------------------------------------------------------------
alter table public.recurring_expenses add column version integer not null default 1;

create trigger recurring_version
  before update of concept, category_id, payment_method_id, card_id, paid_by_member_id, estimated_minor, date_rule,
                   auto_confirm, split_basis, scope, visibility, starts_on, ends_on on public.recurring_expenses
  for each row when ((old.concept, old.category_id, old.payment_method_id, old.card_id, old.paid_by_member_id, old.estimated_minor,
                      old.date_rule, old.auto_confirm, old.split_basis, old.scope, old.visibility, old.starts_on, old.ends_on)
                     is distinct from (new.concept, new.category_id, new.payment_method_id, new.card_id, new.paid_by_member_id,
                                       new.estimated_minor, new.date_rule, new.auto_confirm, new.split_basis, new.scope,
                                       new.visibility, new.starts_on, new.ends_on))
  execute function private.bump_version();

create function private.bump_recurring_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.recurring_expenses r set version = r.version + 1 where r.id = old.recurring_id;
  return null;
end $$;
revoke all on function private.bump_recurring_version() from public, anon, authenticated;

create trigger recurring_shares_bump_version
  after delete on public.recurring_shares
  for each row execute function private.bump_recurring_version();

-- ---------------------------------------------------------------------------
-- Lo que escribe `api`, solo en su hogar. Quién puede con cada fijo lo decide la operación
-- (canEditExpense). Nada se borra: terminar un fijo es ponerle `ends_on`; las partes se reemplazan.
-- ---------------------------------------------------------------------------
grant insert (id, household_id, concept, category_id, payment_method_id, card_id, paid_by_member_id, estimated_minor, date_rule,
              auto_confirm, split_basis, scope, visibility, starts_on, ends_on, created_by_member_id),
      update (concept, category_id, payment_method_id, card_id, paid_by_member_id, estimated_minor, date_rule, auto_confirm,
              split_basis, scope, visibility, starts_on, ends_on)
  on public.recurring_expenses to hogarly_api;
create policy recurring_api_insert on public.recurring_expenses for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy recurring_api_update on public.recurring_expenses for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

grant insert (recurring_id, household_id, member_id, weight), delete on public.recurring_shares to hogarly_api;
create policy recurring_shares_api_insert on public.recurring_shares for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy recurring_shares_api_delete on public.recurring_shares for delete to hogarly_api
  using (household_id = (select private.my_household_id()));

grant insert (id, household_id, recurring_id, cycle_id, expected_on, estimated_minor),
      update (expected_on, estimated_minor, status, transaction_id)
  on public.recurring_occurrences to hogarly_api;
create policy occurrences_api_insert on public.recurring_occurrences for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy occurrences_api_update on public.recurring_occurrences for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

-- ---------------------------------------------------------------------------
-- Realtime: la app relee los fijos cuando cambian.
-- ---------------------------------------------------------------------------
create trigger notify_change after insert or update or delete on public.recurring_expenses
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.recurring_shares
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.recurring_occurrences
  for each row execute function private.notify_change();
