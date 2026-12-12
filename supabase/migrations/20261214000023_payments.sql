-- Pagos (fase 4, entrega 2). La tabla y su lectura (RLS) ya existían; esta migración agrega la versión del pago
-- (ediciones a la vez), las fechas no futuras, el aviso por Realtime, lo que escribe `api` y la lectura de quien
-- tiene que confirmar sin ser parte. No crea tablas ni secuencias.

alter table public.settlement_payments add column version integer not null default 1;
alter table public.settlement_payments
  add constraint settlement_payments_rejection_note check (status <> 'rejected' or rejection_note is not null),
  add constraint settlement_payments_rejection_length check (rejection_note is null or length(rejection_note) <= 200);

create trigger payments_version
  before update of amount_minor, paid_on, note, status on public.settlement_payments
  for each row when ((old.amount_minor, old.paid_on, old.note, old.status)
                     is distinct from (new.amount_minor, new.paid_on, new.note, new.status))
  execute function private.bump_version();

create function private.no_future_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.paid_on > private.household_today(new.household_id) then
    raise exception 'La fecha no puede ser futura' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function private.no_future_payment() from public, anon, authenticated;

create trigger payments_no_future_date
  before insert or update of paid_on on public.settlement_payments
  for each row execute function private.no_future_payment();

create trigger notify_change after insert or update or delete on public.settlement_payments
  for each row execute function private.notify_change();

-- ---------------------------------------------------------------------------
-- Si quien actúa por el que cobra es quien actúa por el que paga (el responsable que le paga a quien tiene a cargo),
-- confirma otro registrado, que no es parte: tiene que poder ver el pago aunque el hogar sea cerrado.
-- ---------------------------------------------------------------------------
create function private.needs_third_party(p_from uuid, p_to uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select case when f.user_id is not null and f.status = 'active' then f.id else f.guardian_member_id end
            from public.household_members f where f.id = p_from)
       = (select case when t.user_id is not null and t.status = 'active' then t.id else t.guardian_member_id end
            from public.household_members t where t.id = p_to);
$$;
revoke all on function private.needs_third_party(uuid, uuid) from public, anon;
grant execute on function private.needs_third_party(uuid, uuid) to authenticated, hogarly_api;

drop policy payments_read on public.settlement_payments;
create policy payments_read on public.settlement_payments for select to authenticated
  using (household_id = (select private.my_household_id())
         and (from_member_id = any ((select private.my_payable_ids())::uuid[])
              or to_member_id = any ((select private.my_payable_ids())::uuid[])
              or created_by_member_id = (select private.my_member_id())
              or (select private.household_is_open())
              or private.needs_third_party(from_member_id, to_member_id)));

-- ---------------------------------------------------------------------------
-- Lo que escribe `api`, solo en su hogar. Quién puede cada paso lo decide la operación (src/domain/payments.ts);
-- la base no distingue roles acá. Ningún pago se borra: se cancela.
-- ---------------------------------------------------------------------------
grant insert (id, household_id, from_member_id, to_member_id, amount_minor, paid_on, note, status, created_by_member_id,
              resolved_by_member_id, resolved_at, resolved_on_behalf, resolved_by_payer),
      update (amount_minor, paid_on, note, status, resolved_by_member_id, resolved_at, resolved_on_behalf, resolved_by_payer,
              rejection_note)
  on public.settlement_payments to hogarly_api;
create policy payments_api_insert on public.settlement_payments for insert to hogarly_api
  with check (household_id = (select private.my_household_id()));
create policy payments_api_update on public.settlement_payments for update to hogarly_api
  using (household_id = (select private.my_household_id()))
  with check (household_id = (select private.my_household_id()));
