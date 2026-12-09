begin;
select plan(10);
select tests.seed_home();
select tests.seed_balances();

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select count(*) from public.transactions where visibility = 'private'), 2::bigint, 'Ana ve los privados de Beto que ella pagó');
select tests.as_user('00000000-0000-0000-0000-0000000000c1');
select is((select count(*) from public.transactions where visibility = 'private'), 0::bigint, 'Caro no ve los privados de Beto');
select is((select count(*) from public.transaction_shares where amount_minor in (15000000, 4000000)), 0::bigint, 'Caro tampoco ve sus repartos');
select is((select count(*) from public.purchases), 4::bigint, 'Caro tampoco ve sus compras');
select is((select count(*) from public.settlement_payments), 0::bigint, 'Caro no ve pagos entre Ana y Beto');
select throws_ok($$select * from public.my_balances('1b000000-0000-0000-0000-000000000000')$$, '42501', null, 'Caro no puede pedir el saldo de Beto');
select tests.as_user('00000000-0000-0000-0000-0000000000f1');
select is((select count(*) from public.transactions) + (select count(*) from public.categories where name = 'Comida')
        + (select count(*) from public.household_members where display_name <> 'Zoe'), 0::bigint, 'otro hogar no ve nada');
select throws_ok($$insert into public.categories (household_id, name) values ('10000000-0000-0000-0000-000000000000', 'x')$$, '42501', null, 'otro hogar no crea categorías acá');

-- Pasar a privado a quien ya tiene gastos no toca ninguno (la visibilidad se guarda al cargar).
select tests.as_owner();
select set_config('t.before', (select md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.transactions t)
                           || (select md5(coalesce(string_agg(s::text, '|' order by s.transaction_id, s.member_id), '')) from public.transaction_shares s), true);
select tests.as_api('00000000-0000-0000-0000-0000000000c1');
update public.household_members set visibility = 'private' where id = '1c000000-0000-0000-0000-000000000000';
select tests.as_owner();
select is((select visibility::text from public.household_members where id = '1c000000-0000-0000-0000-000000000000'), 'private', 'Caro pasó a privado');
select is((select md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.transactions t)
       || (select md5(coalesce(string_agg(s::text, '|' order by s.transaction_id, s.member_id), '')) from public.transaction_shares s),
  current_setting('t.before'), 'y ningún gasto ni reparto cambió');

select * from finish();
rollback;
