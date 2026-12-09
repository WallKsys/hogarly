-- Compras (fase 3b, entrega 1). Las reglas del reparto, las cuotas y el período de cada cuota las
-- calcula `api` (src/domain); la base guarda los invariantes: sumas y signos (ya estaban), la
-- versión de la compra, que no haya fechas futuras y el aviso por Realtime. Esta migración no crea
-- tablas ni secuencias.

-- ---------------------------------------------------------------------------
-- Versión (ediciones a la vez): una por compra, con todas sus cuotas y partes. La sube la base
-- cada vez que cambia una cuota (crear, editar, borrar) o se mueve de resumen.
-- ---------------------------------------------------------------------------
alter table public.purchases add column version integer not null default 1;

create function private.bump_purchase_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.purchases p set version = p.version + 1 where p.id = coalesce(new.purchase_id, old.purchase_id);
  return null;
end $$;
revoke all on function private.bump_purchase_version() from public, anon, authenticated;

create trigger transactions_bump_purchase_version
  after insert or update or delete on public.transactions
  for each row execute function private.bump_purchase_version();

create trigger purchases_version
  before update of statement_shift on public.purchases
  for each row when (old.statement_shift is distinct from new.statement_shift)
  execute function private.bump_version();

-- ---------------------------------------------------------------------------
-- Sin fechas futuras, con la zona del hogar y la hora del servidor.
-- ---------------------------------------------------------------------------
create function private.no_future_date()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.purchased_on > private.household_today(new.household_id) then
    raise exception 'La fecha no puede ser futura' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function private.no_future_date() from public, anon, authenticated;

create trigger purchases_no_future_date
  before insert or update of purchased_on on public.purchases
  for each row execute function private.no_future_date();
create trigger transactions_no_future_date
  before insert or update of purchased_on on public.transactions
  for each row execute function private.no_future_date();

-- ---------------------------------------------------------------------------
-- Lo que escribe `api`, solo en su hogar. Quién puede con cada gasto lo decide la operación
-- (canEditExpense); la base no distingue roles acá. Borrar es lógico: ninguna fila se borra, salvo
-- las partes, que se reemplazan al editar el reparto.
-- ---------------------------------------------------------------------------
grant insert (id, household_id, payment_method_id, purchased_on, first_installment, installment_count, statement_shift, created_by_member_id),
      update (statement_shift)
  on public.purchases to hogarly_api;
create policy purchases_api_insert on public.purchases for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy purchases_api_update on public.purchases for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

grant insert (household_id, purchase_id, cycle_id, statement_id, category_id, payment_method_id, card_id, paid_by_member_id, concept,
              purchased_on, amount_minor, is_refund, refund_of_purchase_id, installment_number, installment_count, scope, visibility,
              created_by_member_id),
      update (cycle_id, statement_id, category_id, concept, amount_minor, scope, visibility, updated_by_member_id, updated_at,
              deleted_by_member_id, deleted_at)
  on public.transactions to hogarly_api;
create policy transactions_api_insert on public.transactions for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy transactions_api_update on public.transactions for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));

grant insert (transaction_id, household_id, member_id, amount_minor), delete on public.transaction_shares to hogarly_api;
create policy shares_api_insert on public.transaction_shares for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy shares_api_delete on public.transaction_shares for delete to hogarly_api
  using (household_id = (select private.my_household_id()));

-- ---------------------------------------------------------------------------
-- Realtime: la app relee los gastos cuando cambian.
-- ---------------------------------------------------------------------------
create trigger notify_change after insert or update or delete on public.purchases
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.transactions
  for each row execute function private.notify_change();
create trigger notify_change after insert or update or delete on public.transaction_shares
  for each row execute function private.notify_change();
