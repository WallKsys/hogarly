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
