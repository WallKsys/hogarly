-- Cada monto con su moneda: quien escribe sin mandarla toma la del hogar, una compra tiene una sola, y los
-- saldos van separados por moneda.
begin;
select plan(15);
select tests.seed_home();
select tests.seed_balances();

select has_column('public', t::name, 'currency_code', t || ' guarda su moneda')
  from unnest(array['purchases', 'transactions', 'recurring_expenses', 'settlement_payments', 'budget_configs']) t;

select is((select count(*) from (
    select currency_code, household_id from public.purchases
    union all select currency_code, household_id from public.transactions
    union all select currency_code, household_id from public.settlement_payments) x
  join public.households h on h.id = x.household_id where x.currency_code is distinct from h.currency_code),
  0::bigint, 'lo que se escribe sin moneda nace en la del hogar');

update public.households set currency_code = 'USD' where id = '10000000-0000-0000-0000-000000000000';
create temp table t_new on commit drop as select tests.tx('1a', 100, 'common', 'open', '{"1a":50,"1b":50}') as id;
select is((select currency_code::text from public.transactions where id = (select id from t_new)), 'USD', 'lo nuevo nace en la predeterminada');
select is((select count(*) from public.transactions where id <> (select id from t_new) and currency_code <> 'ARS'), 0::bigint,
  'lo ya cargado conserva la suya');

insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id, currency_code)
values ('5e000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
        current_date - 1, '1a000000-0000-0000-0000-000000000000', 'EUR');
insert into public.transactions (id, household_id, purchase_id, cycle_id, category_id, payment_method_id, paid_by_member_id,
  purchased_on, amount_minor, scope, visibility, created_by_member_id)
values ('5f000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', '5e000000-0000-0000-0000-000000000001',
        'c0000000-0000-0000-0000-000000000000', 'ca000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
        '1a000000-0000-0000-0000-000000000000', current_date - 1, 100, 'common', 'open', '1a000000-0000-0000-0000-000000000000');
select is((select currency_code::text from public.transactions where id = '5f000000-0000-0000-0000-000000000001'), 'EUR',
  'la cuota toma la moneda de su compra');
select throws_ok($$update public.transactions set currency_code = 'BRL' where id = '5f000000-0000-0000-0000-000000000001'$$,
  '23503', null, 'una cuota no puede tener otra moneda que su compra');
update public.purchases set currency_code = 'BRL' where id = '5e000000-0000-0000-0000-000000000001';
select is((select currency_code::text from public.transactions where id = '5f000000-0000-0000-0000-000000000001'), 'BRL',
  'cambiar la de la compra cambia sus cuotas');
select throws_ok($$update public.purchases set currency_code = 'us' where id = '5e000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'la moneda es un código de tres letras');

select is(private.has_live_refunds('5e000000-0000-0000-0000-000000000001'), false, 'sin reintegros');
insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id, currency_code)
values ('5e000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
        current_date - 1, '1a000000-0000-0000-0000-000000000000', 'BRL');
insert into public.transactions (id, household_id, purchase_id, cycle_id, category_id, payment_method_id, paid_by_member_id,
  purchased_on, amount_minor, is_refund, refund_of_purchase_id, scope, visibility, created_by_member_id)
values ('5f000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000000', '5e000000-0000-0000-0000-000000000002',
        'c0000000-0000-0000-0000-000000000000', 'ca000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
        '1a000000-0000-0000-0000-000000000000', current_date - 1, -10, true, '5e000000-0000-0000-0000-000000000001', 'common', 'open',
        '1a000000-0000-0000-0000-000000000000');
select is(private.has_live_refunds('5e000000-0000-0000-0000-000000000001'), true, 'con un reintegro vivo');
update public.transactions set deleted_at = now(), deleted_by_member_id = '1a000000-0000-0000-0000-000000000000'
 where id = '5f000000-0000-0000-0000-000000000002';
select is(private.has_live_refunds('5e000000-0000-0000-0000-000000000001'), false, 'uno borrado no cuenta');

select * from finish();
rollback;
