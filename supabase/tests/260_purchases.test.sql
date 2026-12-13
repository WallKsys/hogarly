-- Compras: las escribe `api` (solo en su hogar), la base sube la versión de la compra cuando cambia
-- alguna de sus cuotas, rechaza fechas futuras (zona del hogar) y avisa por Realtime.
begin;
select plan(13);
select tests.seed_home();
delete from realtime.messages;
-- `api` calcula "hoy" por su cuenta (src/domain); la prueba lo toma de la base como dueño.
select set_config('t.today', private.household_today('10000000-0000-0000-0000-000000000000')::text, true);

select tests.as_api('00000000-0000-0000-0000-0000000000a1');

-- Compra de dos cuotas con sus partes, como la arma `api`.
select lives_ok($$
  insert into public.purchases (id, household_id, payment_method_id, purchased_on, installment_count, created_by_member_id)
  values ('f0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
          current_setting('t.today')::date, 2, '1a000000-0000-0000-0000-000000000000');
  insert into public.transactions (household_id, purchase_id, cycle_id, category_id, payment_method_id, paid_by_member_id,
    purchased_on, amount_minor, installment_number, installment_count, scope, visibility, created_by_member_id)
  select '10000000-0000-0000-0000-000000000000',
         'f0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000000', 'ca000000-0000-0000-0000-000000000000',
         'da000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000',
         current_setting('t.today')::date, 1000, n, 2, 'common', 'open',
         '1a000000-0000-0000-0000-000000000000'
    from generate_series(1, 2) n;
  insert into public.transaction_shares (transaction_id, household_id, member_id, amount_minor)
  select t.id, '10000000-0000-0000-0000-000000000000', m, 500
    from public.transactions t, unnest(array['1a000000-0000-0000-0000-000000000000', '1c000000-0000-0000-0000-000000000000']::uuid[]) m
   where t.purchase_id = 'f0000000-0000-0000-0000-000000000001';
$$, 'api crea la compra, sus cuotas y sus partes en su hogar');

-- Versión
select is((select version from public.purchases where id = 'f0000000-0000-0000-0000-000000000001'), 3,
  'crear las dos cuotas sube la versión de la compra una vez por cuota');
update public.transactions set concept = 'Heladera'
 where purchase_id = 'f0000000-0000-0000-0000-000000000001' and installment_number = 1;
select is((select version from public.purchases where id = 'f0000000-0000-0000-0000-000000000001'), 4, 'cambiar una cuota sube la versión');
update public.transactions set deleted_at = now(), deleted_by_member_id = '1a000000-0000-0000-0000-000000000000'
 where purchase_id = 'f0000000-0000-0000-0000-000000000001' and installment_number = 2;
select is((select version from public.purchases where id = 'f0000000-0000-0000-0000-000000000001'), 5, 'y borrarla (lógico)');
select throws_ok($$update public.purchases set version = 99 where id = 'f0000000-0000-0000-0000-000000000001'$$, '42501', null,
  'la versión la escribe solo la base');
select lives_ok($$delete from public.transaction_shares where transaction_id in
  (select id from public.transactions where purchase_id = 'f0000000-0000-0000-0000-000000000001' and installment_number = 2)$$,
  'api reemplaza las partes de una cuota');

-- Límite del hogar
select throws_ok($$insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
  values (gen_random_uuid(), '20000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000', private.household_today('20000000-0000-0000-0000-000000000000'),
          '2f000000-0000-0000-0000-000000000000')$$, '42501', null, 'no crea compras en otro hogar');

-- Fecha sin futuro, con la zona del hogar
select throws_ok($$insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
  values (gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
          current_setting('t.today')::date + 1, '1a000000-0000-0000-0000-000000000000')$$,
  '23514', 'La fecha no puede ser futura', 'una compra de mañana se rechaza');
select tests.as_owner();
select throws_ok($$update public.transactions set purchased_on = current_setting('t.today')::date + 1
  where purchase_id = 'f0000000-0000-0000-0000-000000000001'$$, '23514', 'La fecha no puede ser futura',
  'y también cambiar la fecha de una cuota');
select tests.as_api('00000000-0000-0000-0000-0000000000a1');

-- Un hogar con la zona muy adelantada: "hoy" es el suyo, no el del servidor.
select tests.as_owner();
update public.households set time_zone = 'Pacific/Kiritimati' where id = '10000000-0000-0000-0000-000000000000';
select set_config('t.today', private.household_today('10000000-0000-0000-0000-000000000000')::text, true);
select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
  values (gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
          current_setting('t.today')::date, '1a000000-0000-0000-0000-000000000000')$$,
  'el día de hoy del hogar se acepta, aunque no sea el del servidor');
select throws_ok($$insert into public.purchases (id, household_id, payment_method_id, purchased_on, created_by_member_id)
  values (gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000',
          current_setting('t.today')::date + 1, '1a000000-0000-0000-0000-000000000000')$$,
  '23514', null, 'y el siguiente no');

-- La app sigue sin escribir
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update public.transactions set concept = 'x'$$, '42501', null, 'la app no cambia gastos');

-- Realtime
select tests.as_owner();
select set_eq($$select distinct payload->>'table' from realtime.messages where payload->>'table' in ('purchases', 'transactions', 'transaction_shares')$$,
  array['purchases', 'transactions', 'transaction_shares'], 'las tres tablas avisan por Realtime');

select * from finish();
rollback;
