-- Varias monedas en un hogar: cada compra, cuota, fijo, pago y tope guarda la suya. La del hogar queda como
-- predeterminada: quien escribe sin mandar moneda (la función de hoy, una app sin actualizar) toma esa.

do $$
declare
  t text;
begin
  foreach t in array array['purchases', 'transactions', 'recurring_expenses', 'settlement_payments', 'budget_configs'] loop
    execute format('alter table public.%I add column currency_code char(3)', t);
    -- Rellenar no es un cambio de nadie: sin subir versiones ni avisar por Realtime.
    execute format('alter table public.%I disable trigger user', t);
    execute format('update public.%I x set currency_code = h.currency_code from public.households h where h.id = x.household_id', t);
    execute format('alter table public.%I enable trigger user', t);
    execute format('alter table public.%I alter column currency_code set not null', t);
    execute format('alter table public.%I add constraint %I check (currency_code ~ %L)', t, t || '_currency_code_check', '^[A-Z]{3}$');
    execute format('grant insert (currency_code) on public.%I to hogarly_api', t);
  end loop;
end $$;

grant update (currency_code) on public.purchases, public.recurring_expenses, public.budget_configs to hogarly_api;
grant update (currency_code, currency_exponent) on public.households to hogarly_api;

-- Una compra tiene una sola moneda: cada cuota lleva la de su compra, y cambiarla arrastra las cuotas.
alter table public.purchases add constraint purchases_currency_key unique (household_id, id, currency_code);
alter table public.transactions add constraint transactions_purchase_currency_fkey
  foreign key (household_id, purchase_id, currency_code) references public.purchases (household_id, id, currency_code)
  on update cascade;

-- security definer: al insertar, quien escribe todavía no ve por RLS una compra sin cuotas.
create function private.default_currency()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.currency_code is null then
    select h.currency_code into new.currency_code from public.households h where h.id = new.household_id;
  end if;
  return new;
end $$;

create function private.default_transaction_currency()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.currency_code is null then
    select p.currency_code into new.currency_code from public.purchases p where p.id = new.purchase_id;
  end if;
  return new;
end $$;
revoke all on function private.default_currency(), private.default_transaction_currency() from public, anon, authenticated;

create trigger purchases_currency before insert on public.purchases
  for each row execute function private.default_currency();
create trigger recurring_expenses_currency before insert on public.recurring_expenses
  for each row execute function private.default_currency();
create trigger settlement_payments_currency before insert on public.settlement_payments
  for each row execute function private.default_currency();
create trigger budget_configs_currency before insert on public.budget_configs
  for each row execute function private.default_currency();
create trigger transactions_currency before insert on public.transactions
  for each row execute function private.default_transaction_currency();

-- Un reintegro vivo ata la moneda de su compra. security definer: quien edita puede no verlo.
create function private.has_live_refunds(p_purchase uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.transactions t where t.refund_of_purchase_id = p_purchase and t.deleted_at is null)
$$;
revoke all on function private.has_live_refunds(uuid) from public, anon, authenticated;
grant execute on function private.has_live_refunds(uuid) to hogarly_api;

-- ---------------------------------------------------------------------------
-- Saldos por moneda: las mismas reglas de 000000 y 000022, con la moneda al final y sin compensar una con otra.
-- ---------------------------------------------------------------------------
drop function public.my_balances(uuid), public.balance_breakdown(uuid, uuid), public.household_transfers();

create function public.my_balances(p_member uuid default null)
returns table (other_member_id uuid, owed_minor bigint, currency_code text)
language plpgsql stable security definer set search_path = '' as $$
declare
  me    uuid := coalesce(p_member, private.my_member_id());
  hh    uuid := private.my_household_id();
  today date;
begin
  if me is null or not (me = any (private.my_payable_ids())) then
    raise exception 'Sin acceso a ese saldo' using errcode = 'insufficient_privilege';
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
       and (s.member_id = me or t.paid_by_member_id = me)
    union all
    select p.from_member_id, p.to_member_id, -p.amount_minor, p.currency_code
      from public.settlement_payments p
     where p.household_id = hh and p.status = 'confirmed'
       and (p.from_member_id = me or p.to_member_id = me)
  )
  select case when m.debtor = me then m.creditor else m.debtor end,
         sum(case when m.debtor = me then m.amount else -m.amount end)::bigint,
         m.currency::text
    from movements m
   group by 1, m.currency
  having sum(case when m.debtor = me then m.amount else -m.amount end) <> 0;
end $$;

create function public.balance_breakdown(p_member uuid, p_other uuid)
returns table (kind text, purchase_id uuid, payment_id uuid, occurred_on date, concept text, amount_minor bigint,
               installment_number smallint, installment_count smallint, status text, currency_code text)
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
         x.installment_number, x.installment_count, x.status, x.currency
    from (
      select case when t.is_refund then 'refund' else 'expense' end as kind,
             case when v.ok then t.purchase_id end as purchase_id, null::uuid as payment_id, t.purchased_on as occurred_on,
             case when v.ok then coalesce(t.concept, k.name) end as concept,
             case when s.member_id = p_member then s.amount_minor else -s.amount_minor end as amount_minor,
             t.installment_number, t.installment_count, 'counted'::text as status, t.created_at, t.currency_code::text as currency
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
             case p.status when 'confirmed' then 'counted' else 'pending' end, p.created_at, p.currency_code::text
        from public.settlement_payments p
       where p.household_id = hh and p.status in ('confirmed', 'pending')
         and ((p.from_member_id = p_member and p.to_member_id = p_other)
              or (p.from_member_id = p_other and p.to_member_id = p_member))
    ) x
   order by x.occurred_on desc, x.created_at desc;
end $$;

create function public.household_transfers()
returns table (debtor_id uuid, creditor_id uuid, owed_minor bigint, currency_code text)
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
    select s.member_id as debtor, t.paid_by_member_id as creditor, s.amount_minor as amount, t.currency_code as currency
      from public.transactions t
      join public.transaction_shares s on s.transaction_id = t.id
      join public.billing_cycles c on c.id = t.cycle_id
     where t.household_id = hh and t.deleted_at is null
       and c.starts_on <= today
       and s.member_id <> t.paid_by_member_id
    union all
    select p.from_member_id, p.to_member_id, -p.amount_minor, p.currency_code
      from public.settlement_payments p
     where p.household_id = hh and p.status = 'confirmed'
  ), pairs as (
    select least(m.debtor, m.creditor) as a, greatest(m.debtor, m.creditor) as b, m.currency,
           sum(case when m.debtor < m.creditor then m.amount else -m.amount end) as net
      from movements m group by 1, 2, m.currency
  )
  select case when p.net > 0 then p.a else p.b end,
         case when p.net > 0 then p.b else p.a end,
         abs(p.net)::bigint,
         p.currency::text
    from pairs p where p.net <> 0;
end $$;

revoke all on function public.my_balances(uuid), public.balance_breakdown(uuid, uuid), public.household_transfers() from public, anon;
grant execute on function public.my_balances(uuid), public.balance_breakdown(uuid, uuid), public.household_transfers() to authenticated, hogarly_api;

-- ---------------------------------------------------------------------------
-- Cambiar solo la moneda de un fijo también es un cambio: sube su versión, para que quien tenía
-- abierto el de antes no la pise.
-- ---------------------------------------------------------------------------
drop trigger recurring_version on public.recurring_expenses;
create trigger recurring_version
  before update of concept, category_id, payment_method_id, card_id, paid_by_member_id, estimated_minor, currency_code, date_rule,
                   auto_confirm, split_basis, scope, visibility, starts_on, ends_on on public.recurring_expenses
  for each row when ((old.concept, old.category_id, old.payment_method_id, old.card_id, old.paid_by_member_id, old.estimated_minor,
                      old.currency_code, old.date_rule, old.auto_confirm, old.split_basis, old.scope, old.visibility, old.starts_on,
                      old.ends_on)
                     is distinct from (new.concept, new.category_id, new.payment_method_id, new.card_id, new.paid_by_member_id,
                                       new.estimated_minor, new.currency_code, new.date_rule, new.auto_confirm, new.split_basis,
                                       new.scope, new.visibility, new.starts_on, new.ends_on))
  execute function private.bump_version();
