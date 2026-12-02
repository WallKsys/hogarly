begin;
select plan(12);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
create function pg_temp.por_vencer(p_method uuid) returns bigint language sql security definer as $$
  select count(*) from public.card_statements s where s.payment_method_id = p_method and s.due_on >= private.household_today(pg_temp.m('10')) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;
insert into public.payment_methods (id, household_id, name, payer_member_id, closing_rule, due_rule) values
  (pg_temp.m('d1'), pg_temp.m('10'), 'De Beto', pg_temp.m('1b'), '{"kind":"day_of_month","day":20}', '{"kind":"day_of_month","day":5}'),
  (pg_temp.m('d2'), pg_temp.m('10'), 'A mano', pg_temp.m('1b'), '{"kind":"manual"}', '{"kind":"manual"}');
insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on) values
  (pg_temp.m('10'), pg_temp.m('d1'), pg_temp.m('c0'), current_date - 100, current_date - 85),
  (pg_temp.m('10'), pg_temp.m('d2'), pg_temp.m('c0'), current_date - 100, current_date - 85);

select tests.as_anon();
select throws_ok($$select public.prepare_statements(pg_temp.m('d1'))$$, '42501', null, 'anónimo no');
select tests.as_user(null);
select throws_ok($$select public.prepare_statements(pg_temp.m('d1'))$$, '28000', null, 'sin sesión tampoco');
select tests.as_user(pg_temp.u('c1'));
select throws_ok($$select public.prepare_statements(pg_temp.m('d1'))$$, '42501', null, 'ni quien no es titular ni administra');
select tests.as_user(pg_temp.u('f1'));
select throws_ok($$select public.prepare_statements(pg_temp.m('d1'))$$, 'P0002', null, 'para otro hogar no existe');
select tests.as_user(pg_temp.u('b1'));
select lives_ok($$select public.prepare_statements(pg_temp.m('d1'))$$, 'el titular, con el último ya vencido');
select is(pg_temp.por_vencer(pg_temp.m('d1')), 3::bigint, 'deja tres por vencer');
select lives_ok($$select public.prepare_statements(pg_temp.m('d1'))$$, 'de nuevo');
select is(pg_temp.por_vencer(pg_temp.m('d1')), 3::bigint, 'no crea más');
select lives_ok($$select public.confirm_statement((select id from public.card_statements where payment_method_id = pg_temp.m('d1') order by closes_on desc limit 1))$$, 'y se puede confirmar cualquiera');
select tests.as_user(pg_temp.u('a1'));
select lives_ok($$select public.prepare_statements(pg_temp.m('d2'))$$, 'una administradora, con fechas a mano');
select is(pg_temp.por_vencer(pg_temp.m('d2')), 3::bigint, 'también tres');
select throws_ok($$select public.prepare_statements(pg_temp.m('da'))$$, '23514', null, 'sin cierre no hay resúmenes');

select * from finish();
rollback;
