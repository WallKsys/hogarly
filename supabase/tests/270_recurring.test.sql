-- Fijos: los escribe `api` (solo en su hogar), la base sube la versión del fijo cuando cambia
-- y avisa por Realtime. Una ocurrencia confirmada lleva siempre su gasto.
begin;
select plan(16);
select tests.seed_home();
delete from realtime.messages;

select tests.as_api('00000000-0000-0000-0000-0000000000a1');

select lives_ok($$
  insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, paid_by_member_id,
    estimated_minor, date_rule, auto_confirm, split_basis, scope, visibility, starts_on, created_by_member_id)
  values ('f1000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', 'Alquiler',
    'ca000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000',
    100000, '{"kind":"day_of_month","day":10}', false, 'percentage', 'partial', 'open', current_date,
    '1a000000-0000-0000-0000-000000000000');
  insert into public.recurring_shares (recurring_id, household_id, member_id, weight)
  values ('f1000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000', 70),
         ('f1000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', '1c000000-0000-0000-0000-000000000000', 30);
  insert into public.recurring_occurrences (id, household_id, recurring_id, cycle_id, expected_on, estimated_minor)
  values ('f2000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', 'f1000000-0000-0000-0000-000000000001',
    'c0000000-0000-0000-0000-000000000000', current_date, 100000);
$$, 'api crea un fijo, sus partes y su ocurrencia en su hogar');

select throws_ok($$insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, paid_by_member_id,
    estimated_minor, date_rule, scope, visibility, starts_on, created_by_member_id)
  values (gen_random_uuid(), '20000000-0000-0000-0000-000000000000', 'Ajeno', 'cb000000-0000-0000-0000-000000000000',
    'da000000-0000-0000-0000-000000000000', '2f000000-0000-0000-0000-000000000000', 1, '{"kind":"day_of_month","day":1}',
    'common', 'open', current_date, '2f000000-0000-0000-0000-000000000000')$$, '42501', null, 'no crea fijos en otro hogar');

select is((select version from public.recurring_expenses where id = 'f1000000-0000-0000-0000-000000000001'), 1, 'un fijo nuevo parte de la versión 1');
update public.recurring_expenses set estimated_minor = 120000 where id = 'f1000000-0000-0000-0000-000000000001';
select is((select version from public.recurring_expenses where id = 'f1000000-0000-0000-0000-000000000001'), 2, 'cambiar la estimación sube la versión');
update public.recurring_expenses set ends_on = current_date + 30 where id = 'f1000000-0000-0000-0000-000000000001';
select is((select version from public.recurring_expenses where id = 'f1000000-0000-0000-0000-000000000001'), 3, 'y terminarlo también');
delete from public.recurring_shares where recurring_id = 'f1000000-0000-0000-0000-000000000001'
  and member_id = '1c000000-0000-0000-0000-000000000000';
select is((select version from public.recurring_expenses where id = 'f1000000-0000-0000-0000-000000000001'), 4,
  'reemplazar las partes (borrarlas) también sube la versión');
select throws_ok($$update public.recurring_expenses set version = 99 where id = 'f1000000-0000-0000-0000-000000000001'$$, '42501', null,
  'la versión la escribe solo la base');

select lives_ok($$update public.recurring_occurrences set status = 'skipped' where id = 'f2000000-0000-0000-0000-000000000001'$$,
  'api saltea una ocurrencia');
select throws_ok($$update public.recurring_occurrences set status = 'confirmed' where id = 'f2000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'confirmar sin gasto se rechaza');

select throws_ok($$delete from public.recurring_expenses$$, '42501', null, 'api no borra fijos');
select throws_ok($$delete from public.recurring_occurrences$$, '42501', null, 'ni ocurrencias');

-- Borrar es lógico: queda quién y cuándo, y su moneda deja de contar como usada.
insert into public.recurring_expenses (id, household_id, concept, category_id, payment_method_id, paid_by_member_id,
  estimated_minor, currency_code, date_rule, scope, visibility, starts_on, created_by_member_id)
values ('f1000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000000', 'Seguro',
  'ca000000-0000-0000-0000-000000000000', 'da000000-0000-0000-0000-000000000000', '1a000000-0000-0000-0000-000000000000',
  500, 'CHF', '{"kind":"day_of_month","day":1}', 'common', 'open', current_date, '1a000000-0000-0000-0000-000000000000');
select throws_ok($$update public.recurring_expenses set deleted_at = now() where id = 'f1000000-0000-0000-0000-000000000009'$$,
  '23514', null, 'borrado sin decir quién se rechaza');
select tests.as_owner();
select is((select count(*)::int from public.household_currencies where currency_code = 'CHF'), 1, 'la moneda de un fijo cuenta como usada');
select tests.as_api('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$update public.recurring_expenses set deleted_at = now(), deleted_by_member_id = '1a000000-0000-0000-0000-000000000000'
  where id = 'f1000000-0000-0000-0000-000000000009'$$, 'api marca un fijo como borrado');
select tests.as_owner();
select is((select count(*)::int from public.household_currencies where currency_code = 'CHF'), 0, 'y borrado, ya no');

select tests.as_owner();
select set_eq($$select distinct payload->>'table' from realtime.messages
  where payload->>'table' in ('recurring_expenses', 'recurring_shares', 'recurring_occurrences')$$,
  array['recurring_expenses', 'recurring_shares', 'recurring_occurrences'], 'las tres tablas avisan por Realtime');

select * from finish();
rollback;
