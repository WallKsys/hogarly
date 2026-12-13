-- Salida con saldos y cuotas futuras (diseño 5.1).
-- 1) `private.member_exit_debts` y `public.member_exit_status`: leen si un miembro tiene saldos
--    exigibles distintos de cero o pagos pendientes por confirmar, y con quiénes (sin exponer montos
--    ni gastos privados).
-- 2) `private.handle_member_exit_installments`: al pasar un miembro a inactivo, borra lógicamente
--    sus cuotas futuras en medios propios y pasa al pagador (o al responsable del fondo) su parte
--    en cuotas futuras de tarjetas de otros.

create function private.member_exit_debts(p_member uuid)
returns table (other_member_id uuid, has_balance boolean, has_pending boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  hh    uuid := private.my_household_id();
  today date;
begin
  if not exists (select 1 from public.household_members m where m.id = p_member and m.household_id = hh) then
    return;
  end if;
  today := private.household_today(hh);

  return query
  with movements as (
    select s.member_id as debtor, t.paid_by_member_id as creditor, s.amount_minor as amount, t.currency_code as currency
      from public.transactions t
      join public.transaction_shares s on s.transaction_id = t.id
      join public.billing_cycles c on c.id = t.cycle_id
     where t.household_id = hh and t.deleted_at is null
       and c.starts_on <= today
       and s.member_id <> t.paid_by_member_id
       and (s.member_id = p_member or t.paid_by_member_id = p_member)
    union all
    select p.from_member_id, p.to_member_id, -p.amount_minor, p.currency_code
      from public.settlement_payments p
     where p.household_id = hh and p.status = 'confirmed'
       and (p.from_member_id = p_member or p.to_member_id = p_member)
  ),
  nonzero as (
    select distinct case when m.debtor = p_member then m.creditor else m.debtor end as other_id
      from movements m
     group by 1, m.currency
    having sum(case when m.debtor = p_member then m.amount else -m.amount end) <> 0
  ),
  pending as (
    select distinct case when p.from_member_id = p_member then p.to_member_id else p.from_member_id end as other_id
      from public.settlement_payments p
     where p.household_id = hh and p.status = 'pending'
       and (p.from_member_id = p_member or p.to_member_id = p_member)
  )
  select coalesce(n.other_id, p.other_id) as other_member_id,
         n.other_id is not null as has_balance,
         p.other_id is not null as has_pending
    from nonzero n
    full outer join pending p on p.other_id = n.other_id;
end $$;
revoke all on function private.member_exit_debts(uuid) from public, anon, authenticated;
grant execute on function private.member_exit_debts(uuid) to hogarly_api;

create function public.member_exit_status(p_member uuid default null)
returns table (has_balance boolean, has_pending boolean, counterparties uuid[])
language plpgsql stable security definer set search_path = '' as $$
declare
  hh     uuid := private.my_household_id();
  me     uuid := private.my_member_id();
  target uuid := coalesce(p_member, me);
begin
  if me is null or target is null then
    raise exception 'Sin acceso' using errcode = 'insufficient_privilege';
  end if;
  if target <> me and not private.is_admin() then
    raise exception 'Sin acceso' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.household_members m where m.id = target and m.household_id = hh) then
    raise exception 'Sin acceso' using errcode = 'insufficient_privilege';
  end if;

  return query
  select coalesce(bool_or(d.has_balance), false),
         coalesce(bool_or(d.has_pending), false),
         coalesce(array_agg(d.other_member_id order by d.other_member_id), '{}'::uuid[])
    from private.member_exit_debts(target) d;
end $$;
revoke all on function public.member_exit_status(uuid) from public, anon;
grant execute on function public.member_exit_status(uuid) to authenticated, hogarly_api;

create function private.handle_member_exit_installments()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_today  date := private.household_today(new.household_id);
  v_actor  uuid := coalesce(private.my_member_id(), new.guardian_member_id, new.id);
  v_target uuid;
  r        record;
begin
  -- 1) Cuotas futuras en cuentas que paga quien sale: se van con él y no generan deuda.
  update public.transactions t
     set deleted_at = coalesce(new.left_at, now()),
         deleted_by_member_id = v_actor
    from public.billing_cycles c
   where t.cycle_id = c.id
     and t.household_id = new.household_id
     and t.deleted_at is null
     and t.paid_by_member_id = new.id
     and c.starts_on > v_today;

  -- 2) Cuotas futuras en tarjetas/cuentas de otro: la parte de quien sale pasa a quien paga
  --    (si paga el fondo común, pasa a su responsable porque el fondo no consume).
  for r in
    select t.id as tx_id,
           t.paid_by_member_id as payer_id,
           pm.kind as payer_kind,
           pm.guardian_member_id as payer_guardian,
           s.amount_minor as share_amount
      from public.transactions t
      join public.billing_cycles c on c.id = t.cycle_id
      join public.transaction_shares s on s.transaction_id = t.id and s.member_id = new.id
      join public.household_members pm on pm.id = t.paid_by_member_id
     where t.household_id = new.household_id
       and t.deleted_at is null
       and t.paid_by_member_id <> new.id
       and c.starts_on > v_today
  loop
    v_target := case when r.payer_kind = 'fund' then r.payer_guardian else r.payer_id end;
    insert into public.transaction_shares (transaction_id, household_id, member_id, amount_minor)
    values (r.tx_id, new.household_id, v_target, r.share_amount)
    on conflict (transaction_id, member_id)
    do update set amount_minor = public.transaction_shares.amount_minor + excluded.amount_minor;

    delete from public.transaction_shares
     where transaction_id = r.tx_id and member_id = new.id;
  end loop;

  return null;
end $$;
revoke all on function private.handle_member_exit_installments() from public, anon, authenticated;

create trigger member_exit_future_installments
  after update of status on public.household_members
  for each row when (old.status = 'active' and new.status = 'inactive')
  execute function private.handle_member_exit_installments();
