-- Cada ocurrencia de un fijo guarda su moneda, y la lista de monedas usadas es la de lo que quien mira puede ver.
begin;
select plan(7);
select tests.seed_home();

insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, paid_by_member_id, created_by_member_id,
  estimated_minor, currency_code, date_rule, scope, visibility, starts_on)
values ('5a000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Streaming',
        'ca000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000',
        '1a000000-0000-0000-0000-000000000000', 1000, 'USD', '{"kind":"day_of_month","day":1}', 'common', 'open', current_date);
insert into public.recurring_occurrences (household_id, recurring_id, cycle_id, expected_on, estimated_minor)
values ('10000000-0000-0000-0000-000000000000', '5a000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', current_date, 1000);
select is((select currency_code::text from public.recurring_occurrences), 'USD', 'la ocurrencia nace en la moneda del fijo');
select throws_ok($$update public.recurring_occurrences set currency_code = 'us'$$, '23514', null, 'la moneda es un código de tres letras');

-- Lo usado: ARS (común), EUR (privado de Beto) y BRL (borrado).
create temp table t_common on commit drop as select tests.tx('1a', 100, 'common', 'open', '{"1a":50,"1b":50}') as id;
create temp table t_private on commit drop as select tests.tx('1b', 200, 'personal', 'private', '{"1b":200}', creator => '1b') as id;
create temp table t_gone on commit drop as select tests.tx('1a', 300, 'common', 'open', '{"1a":150,"1b":150}') as id;
update public.purchases set currency_code = 'EUR' where id = (select purchase_id from public.transactions where id = (select id from t_private));
update public.purchases set currency_code = 'BRL' where id = (select purchase_id from public.transactions where id = (select id from t_gone));
update public.transactions set deleted_at = now(), deleted_by_member_id = '1a000000-0000-0000-0000-000000000000' where id = (select id from t_gone);
grant select on t_common, t_private, t_gone to authenticated;

select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select results_eq($$select currency_code::text from public.household_currencies order by 1$$, array['ARS', 'EUR', 'USD'],
  'cada moneda una vez, de movimientos no borrados y de fijos');
select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select results_eq($$select currency_code::text from public.household_currencies order by 1$$, array['ARS', 'USD'],
  'la de un gasto privado ajeno no aparece');
select tests.as_user('00000000-0000-0000-0000-0000000000f1');
select is_empty($$select 1 from public.household_currencies$$, 'otro hogar no ve nada');
select tests.as_anon();
select throws_ok($$select 1 from public.household_currencies$$, '42501', null, 'sin sesión no se lee');
select tests.as_owner();
select has_view('public', 'household_currencies', 'la lista de monedas usadas es una vista');

select * from finish();
rollback;
