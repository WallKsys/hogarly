-- Leer no bloquea el hogar: solo se bloquea cuando hay que crear un período o un resumen.
-- Que no bloquee se comprueba con dos sesiones (scripts/lock-check.sh): una transacción no ve sus propios bloqueos.
begin;
select plan(3);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
grant execute on all functions in schema pg_temp to authenticated;

-- Una tarjeta con sus tres resúmenes por vencer ya guardados.
insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on) values
  (pg_temp.m('c2'), pg_temp.m('10'), 2, current_date + 41, current_date + 70);
insert into public.payment_methods (id, household_id, name, payer_member_id, closing_rule, due_rule) values
  (pg_temp.m('db'), pg_temp.m('10'), 'Tarjeta', pg_temp.m('1a'), '{"kind":"manual"}', '{"kind":"manual"}');
insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on) values
  (pg_temp.m('10'), pg_temp.m('db'), pg_temp.m('c0'), current_date + 3, current_date + 8),
  (pg_temp.m('10'), pg_temp.m('db'), pg_temp.m('c1'), current_date + 33, current_date + 38),
  (pg_temp.m('10'), pg_temp.m('db'), pg_temp.m('c2'), current_date + 63, current_date + 68);

select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select is((select ends_on from public.current_period()), current_date + 9, 'el período de hoy ya estaba');
select lives_ok($$select public.prepare_statements(pg_temp.m('db'))$$, 'los resúmenes ya estaban');
select tests.as_owner();
delete from public.card_statements where payment_method_id = pg_temp.m('db') and cycle_id = pg_temp.m('c2');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select public.prepare_statements(pg_temp.m('db'));
select is((select count(*) from public.card_statements where payment_method_id = pg_temp.m('db')), 3::bigint, 'si falta uno, lo crea');

select * from finish();
rollback;
