-- Cada monto con su moneda: quien escribe sin mandarla toma la del hogar, una compra tiene una sola, y los
-- saldos van separados por moneda.
begin;
select plan(19);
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

-- Saldos: una fila por persona y moneda, sin compensar. Con lo sembrado, Beto le debe 55.000.000 de ARS a Ana;
-- en USD él le debe 50 (el gasto nuevo de arriba) y pagó algo del que Ana debe 1.000.
update public.households set currency_code = 'ARS' where id = '10000000-0000-0000-0000-000000000000';
create temp table t_usd on commit drop as select tests.tx('1b', 2000, 'common', 'open', '{"1a":1000,"1b":1000}', creator => '1b') as id;
update public.purchases set currency_code = 'USD' where id = (select purchase_id from public.transactions where id = (select id from t_usd));

select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select results_eq($$select currency_code, owed_minor from public.my_balances() where other_member_id = '1a000000-0000-0000-0000-000000000000' order by 1$$,
  $$values ('ARS'::text, 55000000::bigint), ('USD'::text, -950::bigint)$$, 'my_balances separa por moneda');
select results_eq($$select currency_code, sum(amount_minor)::bigint from public.balance_breakdown('1b000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000') where status = 'counted' group by 1 order by 1$$,
  $$values ('ARS'::text, 55000000::bigint), ('USD'::text, -950::bigint)$$, 'el detalle suma lo mismo en cada una');

select tests.as_owner();
insert into public.settlement_payments (household_id, from_member_id, to_member_id, amount_minor, paid_on, created_by_member_id, status, resolved_by_member_id, resolved_at, currency_code)
values ('10000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000', '1b000000-0000-0000-0000-000000000000', 400, private.household_today('10000000-0000-0000-0000-000000000000'),
        '1a000000-0000-0000-0000-000000000000', 'confirmed', '1b000000-0000-0000-0000-000000000000', now(), 'USD');
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select results_eq($$select currency_code, owed_minor from public.my_balances() where other_member_id = '1a000000-0000-0000-0000-000000000000' order by 1$$,
  $$values ('ARS'::text, 55000000::bigint), ('USD'::text, -550::bigint)$$, 'un pago en USD baja solo la deuda en USD');

-- El hogar abierto: sin gastos ni personas privadas.
select tests.as_owner();
delete from public.transaction_shares where transaction_id in (select id from public.transactions where visibility = 'private');
delete from public.transactions where visibility = 'private';
update public.household_members set visibility = 'open' where household_id = '10000000-0000-0000-0000-000000000000';
select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select set_eq($$select debtor_id, creditor_id, owed_minor, currency_code from public.household_transfers()$$,
  $$values ('1b000000-0000-0000-0000-000000000000'::uuid, '1a000000-0000-0000-0000-000000000000'::uuid, 36000000::bigint, 'ARS'::text),
           ('1c000000-0000-0000-0000-000000000000'::uuid, '1e000000-0000-0000-0000-000000000000'::uuid, 3000000::bigint, 'ARS'::text),
           ('1a000000-0000-0000-0000-000000000000'::uuid, '1b000000-0000-0000-0000-000000000000'::uuid, 550::bigint, 'USD'::text)$$,
  'las transferencias no compensan una moneda con otra');

select * from finish();
rollback;
