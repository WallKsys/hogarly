-- Saldos (fase 4, entrega 1): el detalle renglón por renglón de un par y las deudas de todo el hogar.
-- Son consultas de solo lectura, con las mismas reglas que `my_balances`: cuentan los gastos no
-- borrados cuyo período ya empezó (reintegros en negativo) y los pagos confirmados. El pago
-- pendiente se muestra, pero no suma. No crean tablas ni cambian datos.

-- ---------------------------------------------------------------------------
-- Renglones entre `p_member` (yo o alguien a mi cargo) y `p_other`. Positivo: `p_member` le debe a
-- `p_other`. Sumar los `counted` da lo mismo que `my_balances` para ese par. El concepto (o la
-- categoría, si el gasto no tiene) y el gasto al que pertenece van solo si quien llama puede ver el
-- gasto: si no, vienen nulos.
-- ---------------------------------------------------------------------------
create function public.balance_breakdown(p_member uuid, p_other uuid)
returns table (kind text, purchase_id uuid, payment_id uuid, occurred_on date, concept text, amount_minor bigint,
               installment_number smallint, installment_count smallint, status text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  hh    uuid := private.my_household_id();
  today date;
begin
  if p_member is null or not (p_member = any (private.my_payable_ids()))
     or not exists (select 1 from public.household_members m where m.id = p_other and m.household_id = hh) then
    raise exception 'Sin acceso a ese saldo' using errcode = 'insufficient_privilege';
  end if;
  today := private.household_today(hh);

  return query
  select x.kind, x.purchase_id, x.payment_id, x.occurred_on, x.concept, x.amount_minor,
         x.installment_number, x.installment_count, x.status
    from (
      select case when t.is_refund then 'refund' else 'expense' end as kind,
             case when v.ok then t.purchase_id end as purchase_id, null::uuid as payment_id, t.purchased_on as occurred_on,
             case when v.ok then coalesce(t.concept, k.name) end as concept,
             case when s.member_id = p_member then s.amount_minor else -s.amount_minor end as amount_minor,
             t.installment_number, t.installment_count, 'counted'::text as status, t.created_at
        from public.transactions t
        join public.transaction_shares s on s.transaction_id = t.id
        join public.billing_cycles c on c.id = t.cycle_id
        join public.categories k on k.id = t.category_id
        cross join lateral (select private.can_see_transaction(t.id) as ok) v
       where t.household_id = hh and t.deleted_at is null
         and c.starts_on <= today
         and s.member_id <> t.paid_by_member_id
         and ((s.member_id = p_member and t.paid_by_member_id = p_other)
              or (s.member_id = p_other and t.paid_by_member_id = p_member))
      union all
      select 'payment', null::uuid, p.id, p.paid_on, null::text,
             case when p.from_member_id = p_member then -p.amount_minor else p.amount_minor end,
             1::smallint, 1::smallint,
             case p.status when 'confirmed' then 'counted' else 'pending' end, p.created_at
        from public.settlement_payments p
       where p.household_id = hh and p.status in ('confirmed', 'pending')
         and ((p.from_member_id = p_member and p.to_member_id = p_other)
              or (p.from_member_id = p_other and p.to_member_id = p_member))
    ) x
   order by x.occurred_on desc, x.created_at desc;
end $$;

-- ---------------------------------------------------------------------------
-- Las deudas de a pares de todo el hogar, para armar "Para saldar todo". Solo si el hogar es abierto
-- por completo (nadie privado y ningún gasto privado guardado): si no, devolverlas dejaría deducir
-- gastos ajenos. Una fila por par, de quien debe a quien cobra.
-- ---------------------------------------------------------------------------
create function public.household_transfers()
returns table (debtor_id uuid, creditor_id uuid, owed_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  hh    uuid := private.my_household_id();
  today date;
begin
  if hh is null or not private.household_is_open() then return; end if;
  today := private.household_today(hh);

  return query
  with movements as (
    select s.member_id as debtor, t.paid_by_member_id as creditor, s.amount_minor as amount
      from public.transactions t
      join public.transaction_shares s on s.transaction_id = t.id
      join public.billing_cycles c on c.id = t.cycle_id
     where t.household_id = hh and t.deleted_at is null
       and c.starts_on <= today
       and s.member_id <> t.paid_by_member_id
    union all
    select p.from_member_id, p.to_member_id, -p.amount_minor
      from public.settlement_payments p
     where p.household_id = hh and p.status = 'confirmed'
  ), pairs as (
    select least(m.debtor, m.creditor) as a, greatest(m.debtor, m.creditor) as b,
           sum(case when m.debtor < m.creditor then m.amount else -m.amount end) as net
      from movements m group by 1, 2
  )
  select case when p.net > 0 then p.a else p.b end,
         case when p.net > 0 then p.b else p.a end,
         abs(p.net)::bigint
    from pairs p where p.net <> 0;
end $$;

revoke all on function public.balance_breakdown(uuid, uuid), public.household_transfers() from public, anon;
grant execute on function public.balance_breakdown(uuid, uuid), public.household_transfers() to authenticated, hogarly_api;
