begin;
select plan(34);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
create function pg_temp.st(p_seq int) returns uuid language sql security definer as $$
  select s.id from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id where s.payment_method_id = pg_temp.m('d1') and c.seq = p_seq $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Ana administra y no es titular. La cuenta la paga Beto; otra, el fondo a cargo de Caro.
update public.household_members set guardian_member_id = pg_temp.m('1c') where id = pg_temp.m('1e');
insert into public.payment_methods (id, household_id, name, payer_member_id, closing_rule, due_rule) values
  (pg_temp.m('d1'), pg_temp.m('10'), 'De Beto', pg_temp.m('1b'), '{"kind":"day_of_month","day":20}', '{"kind":"day_of_month","day":5}'),
  (pg_temp.m('d2'), pg_temp.m('10'), 'Del fondo', pg_temp.m('1e'), '{"kind":"manual"}', '{"kind":"manual"}');
-- Cierres alrededor del día 20 más cercano al futuro.
create temp table base as select private.next_occurrence('{"kind":"day_of_month","day":20}', current_date) as d;
grant select on base to authenticated;
insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
select pg_temp.m('10'), pg_temp.m('d1'), pg_temp.m('c0'), d, private.next_occurrence('{"kind":"day_of_month","day":5}', d) from base;
insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
values (pg_temp.m('10'), pg_temp.m('d2'), pg_temp.m('c0'), current_date + 5, current_date + 15);

-- Crear a demanda
select is(private.ensure_statement(pg_temp.m('d1'), (select d from base)), pg_temp.st(0), 'el día del cierre entra en ese');
select is(private.ensure_statement(pg_temp.m('d1'), (select d - 1 from base)), pg_temp.st(0), 'el día anterior también');
select is((select count(*) from public.card_statements where payment_method_id = pg_temp.m('d1')), 1::bigint, 'y no crea otros');
select lives_ok($$select private.ensure_statement(pg_temp.m('d1'), (select d + 1 from base))$$, 'el día siguiente va al próximo');
select ok((select s.closes_on = private.next_occurrence('{"kind":"day_of_month","day":20}', b.d) from public.card_statements s, base b where s.id = pg_temp.st(1)), 'que cierra un mes después, en el período siguiente');
select is(private.ensure_statement(pg_temp.m('d1'), (select d + 1 from base)), pg_temp.st(1), 'pedirlo de nuevo da el mismo');
select lives_ok($$select private.ensure_statement(pg_temp.m('d1'), (select (d + interval '5 months')::date from base))$$, 'varios meses hacia adelante');
select lives_ok($$select private.ensure_statement(pg_temp.m('d1'), (select (d - interval '4 months')::date from base))$$, 'y hacia atrás');
select is((select count(*) from public.card_statements where payment_method_id = pg_temp.m('d1')), 10::bigint, 'uno por mes: cuatro atrás, el primero y cinco adelante');
select is_empty($$select 1 from public.card_statements a join public.billing_cycles ca on ca.id = a.cycle_id
  join public.card_statements b on b.payment_method_id = a.payment_method_id join public.billing_cycles cb on cb.id = b.cycle_id and cb.seq = ca.seq + 1
  where a.payment_method_id = pg_temp.m('d1') and b.closes_on <= a.closes_on$$, 'en el mismo orden que los períodos');
select is((select max(c.seq) - min(c.seq) + 1 from public.card_statements s join public.billing_cycles c on c.id = s.cycle_id where s.payment_method_id = pg_temp.m('d1')), 10, 'sin saltear períodos');
select is_empty($$select 1 from public.card_statements where payment_method_id = pg_temp.m('d1') and extract(day from closes_on) <> 20$$, 'todos cierran el 20');
select throws_ok($$select private.ensure_statement(pg_temp.m('da'), current_date)$$, '23514', null, 'un medio sin cierre no tiene resúmenes');
select lives_ok($$select private.ensure_statement(pg_temp.m('d2'), current_date + 20)$$, 'a mano también se estima el siguiente');
select is((select max(closes_on) from public.card_statements where payment_method_id = pg_temp.m('d2')), (current_date + 5 + interval '1 month')::date, 'un mes después');

-- Permisos
select tests.as_anon();
select throws_ok($$select public.confirm_statement(pg_temp.st(0))$$, '42501', null, 'anónimo no confirma');
select tests.as_user(null);
select throws_ok($$select public.confirm_statement(pg_temp.st(0))$$, '28000', null, 'sin sesión tampoco');
select tests.as_user(pg_temp.u('c1'));
select throws_ok($$select public.confirm_statement(pg_temp.st(0))$$, '42501', null, 'Caro no es titular de la de Beto');
select throws_ok($$select public.set_statement_dates(pg_temp.st(0), current_date, current_date + 9)$$, '42501', null, 'ni corrige');
select lives_ok($$select public.confirm_statement((select id from public.card_statements where payment_method_id = pg_temp.m('d2') order by closes_on limit 1))$$, 'pero es responsable del fondo');
select tests.as_user(pg_temp.u('f1'));
select throws_ok($$select public.confirm_statement(pg_temp.st(0))$$, 'P0002', null, 'para otro hogar no existe');
select throws_ok($$select public.confirm_statement(gen_random_uuid())$$, 'P0002', null, 'igual que uno inexistente');

-- Corregir
select tests.as_user(pg_temp.u('b1'));
select lives_ok($$select public.confirm_statement(pg_temp.st(0))$$, 'el titular confirma');
select is((select status::text from public.card_statements where id = pg_temp.st(0)), 'confirmed', 'queda confirmado');
select throws_ok($$select public.set_statement_dates(pg_temp.st(1), (select d from base), (select d + 10 from base))$$, '23514', null, 'no puede caer sobre el anterior');
select throws_ok($$select public.set_statement_dates(pg_temp.st(1), (select closes_on from public.card_statements where id = pg_temp.st(2)), (select closes_on + 10 from public.card_statements where id = pg_temp.st(2)))$$, '23514', null, 'ni sobre el siguiente');
select throws_ok($$select public.set_statement_dates(pg_temp.st(1), (select closes_on + 1 from public.card_statements where id = pg_temp.st(1)), (select closes_on + 1 from public.card_statements where id = pg_temp.st(1)))$$, '23514', null, 'el vencimiento es posterior al cierre');
select lives_ok($$select public.set_statement_dates(pg_temp.st(1), (select closes_on - 3 from public.card_statements where id = pg_temp.st(1)), (select due_on from public.card_statements where id = pg_temp.st(1)))$$, 'tres días antes, sí');
select is((select extract(day from closes_on)::int || status::text from public.card_statements where id = pg_temp.st(1)), '17confirmed', 'y queda confirmado');
select is((select extract(day from closes_on)::int from public.card_statements where id = pg_temp.st(2)), 20, 'el siguiente no cambia: la regla es estable');
select tests.as_user(pg_temp.u('a1'));
select lives_ok($$select public.set_statement_dates((select id from public.card_statements where payment_method_id = pg_temp.m('d2') order by closes_on limit 1), current_date + 7, current_date + 17)$$, 'una administradora corrige la del fondo');
select is((select max(closes_on) from public.card_statements where payment_method_id = pg_temp.m('d2')), (current_date + 7 + interval '1 month')::date, 'y la siguiente, a mano, se vuelve a estimar');
select is((select count(distinct cycle_id) from public.card_statements where payment_method_id = pg_temp.m('d2')), 2::bigint, 'sin cambiar de período');
select tests.as_owner();
select is_empty($$select 1 from public.card_statements a join public.billing_cycles ca on ca.id = a.cycle_id
  join public.card_statements b on b.payment_method_id = a.payment_method_id join public.billing_cycles cb on cb.id = b.cycle_id and cb.seq > ca.seq
  where b.closes_on <= a.closes_on$$, 'el orden se mantiene en todos');

select * from finish();
rollback;
