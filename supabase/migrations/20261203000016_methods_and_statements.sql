-- Medios, tarjetas y resúmenes pasan a `api` (savePaymentMethod, saveCard, archivePaymentMethod,
-- archiveCard, prepareStatements, confirmStatement, setStatementDates). Quién administra cada medio
-- y las reglas de fecha están en TypeScript (src/domain/permissions.ts, dateRule.ts, statement.ts,
-- cycles.ts); la base guarda los invariantes, el límite del hogar y las versiones. Se van las
-- funciones SQL del área, las de reglas de fecha y de períodos, y las ayudas que ya nadie usa.

-- ---------------------------------------------------------------------------
-- Versiones (ediciones a la vez): suben cuando cambia lo que se edita en cada pantalla. Las
-- escribe solo la base: `api` no tiene permiso sobre la columna.
-- ---------------------------------------------------------------------------
alter table public.payment_methods add column version integer not null default 1;
alter table public.payment_cards add column version integer not null default 1;
alter table public.card_statements add column version integer not null default 1;

create function private.bump_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end $$;
revoke all on function private.bump_version() from public, anon, authenticated;

create trigger methods_version
  before update of name, payer_member_id, default_split_mode, assigned_member_id, allows_installments,
                   closing_rule, due_rule, archived_at on public.payment_methods
  for each row when ((old.name, old.payer_member_id, old.default_split_mode, old.assigned_member_id, old.allows_installments,
                      old.closing_rule, old.due_rule, old.archived_at)
                     is distinct from (new.name, new.payer_member_id, new.default_split_mode, new.assigned_member_id,
                                       new.allows_installments, new.closing_rule, new.due_rule, new.archived_at))
  execute function private.bump_version();

create trigger cards_version
  before update of holder_member_id, label, split_mode, assigned_member_id, archived_at on public.payment_cards
  for each row when ((old.holder_member_id, old.label, old.split_mode, old.assigned_member_id, old.archived_at)
                     is distinct from (new.holder_member_id, new.label, new.split_mode, new.assigned_member_id, new.archived_at))
  execute function private.bump_version();

create trigger statements_version
  before update of closes_on, due_on, status on public.card_statements
  for each row when ((old.closes_on, old.due_on, old.status) is distinct from (new.closes_on, new.due_on, new.status))
  execute function private.bump_version();

-- ---------------------------------------------------------------------------
-- Lo que escribe `api`, solo en su hogar. Quién puede con cada medio lo decide la operación
-- (canManage): la base no distingue roles acá.
-- ---------------------------------------------------------------------------
grant insert (payer_member_id, assigned_member_id, allows_installments, closing_rule, due_rule),
      update (name, payer_member_id, allows_installments, closing_rule, due_rule)
  on public.payment_methods to hogarly_api;
drop policy methods_api_insert on public.payment_methods;
create policy methods_api_insert on public.payment_methods for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));

grant insert (household_id, payment_method_id, holder_member_id, label, split_mode, assigned_member_id),
      update (holder_member_id, label)
  on public.payment_cards to hogarly_api;
create policy cards_api_insert on public.payment_cards for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));

grant insert (household_id, payment_method_id, cycle_id, closes_on, due_on), update (closes_on, due_on, status), delete
  on public.card_statements to hogarly_api;
create policy statements_api_insert on public.card_statements for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy statements_api_update on public.card_statements for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));
create policy statements_api_delete on public.card_statements for delete to hogarly_api
  using (household_id = (select private.my_household_id()));

-- Si un resumen tiene consumos, aunque quien llama no vea alguno (privado de otro): sacar el cierre
-- borra solo los estimados sin consumos. Lee y no decide nada.
create function private.statement_has_transactions(p_statement uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.transactions t where t.statement_id = p_statement);
$$;
revoke all on function private.statement_has_transactions(uuid) from public, anon, authenticated;
grant execute on function private.statement_has_transactions(uuid) to hogarly_api;

-- ---------------------------------------------------------------------------
-- Las funciones SQL reemplazadas, las reglas de fecha y de períodos (ahora solo en TypeScript) y
-- las ayudas que ya no usa nadie.
-- ---------------------------------------------------------------------------
drop function public.save_payment_method(uuid, text, uuid, public.split_mode, uuid, boolean, jsonb, jsonb, date, smallint);
drop function public.save_card(uuid, uuid, uuid, text, public.split_mode, uuid);
drop function public.archive_card(uuid);
drop function public.archive_payment_method(uuid);
drop function public.prepare_statements(uuid);
drop function public.confirm_statement(uuid);
drop function public.set_statement_dates(uuid, date, date);
drop function private.ensure_statement(uuid, date);
drop function private.my_statement(uuid);
drop function private.my_payment_method(uuid);
drop function private.redate_statements(public.payment_methods);
drop function private.previous_statement(jsonb, jsonb, date, date);
drop function private.next_statement(jsonb, jsonb, date, date);
drop function private.first_due(jsonb, date);
drop function private.check_can_date(uuid);
drop function private.check_active_person(uuid);
drop function private.ensure_cycle_for_date(uuid, date);
drop function private.ensure_cycle_for_seq(uuid, integer);
drop function private.add_cycle(uuid, boolean);
drop function private.last_occurrence(jsonb, date);
drop function private.next_occurrence(jsonb, date);
drop function private.resolve_date_rule(jsonb, date);
drop function private.month_start(date);
drop function private.require_admin();
drop function private.require_member();
drop function private.my_household_member(uuid);
