-- Borrar un fijo es un borrado lógico, como el de un gasto: sus ocurrencias confirmadas apuntan a él y lo
-- cargado queda. `api` lo marca; las lecturas lo ignoran.
alter table public.recurring_expenses
  add column deleted_at timestamptz,
  add column deleted_by_member_id uuid,
  add foreign key (household_id, deleted_by_member_id) references public.household_members (household_id, id),
  add check ((deleted_at is null) = (deleted_by_member_id is null));

grant update (deleted_at, deleted_by_member_id) on public.recurring_expenses to hogarly_api;

-- La moneda de un fijo borrado deja de contar como usada.
create or replace view public.household_currencies with (security_invoker = true) as
  select currency_code from public.transactions where deleted_at is null
  union
  select currency_code from public.recurring_expenses where deleted_at is null;
