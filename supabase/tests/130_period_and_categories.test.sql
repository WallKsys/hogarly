begin;
select plan(24);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Hay un período pasado, el actual y dos futuros.
insert into public.billing_cycles (id, household_id, seq, starts_on, ends_on) values
  (pg_temp.m('c9'), pg_temp.m('10'), -1, current_date - 50, current_date - 21),
  (pg_temp.m('c2'), pg_temp.m('10'), 2, current_date + 41, current_date + 71);
insert into public.card_statements (household_id, payment_method_id, cycle_id, closes_on, due_on)
values (pg_temp.m('10'), pg_temp.m('da'), pg_temp.m('c1'), current_date + 5, current_date + 15);
create temp table before as select * from public.billing_cycles where household_id = pg_temp.m('10');
grant select on before to authenticated;

select tests.as_anon();
select throws_ok($$select public.set_period_rule('{"kind":"day_of_month","day":5}')$$, '42501', null, 'anónimo no cambia el período');
select tests.as_user(null);
select throws_ok($$select public.set_period_rule('{"kind":"day_of_month","day":5}')$$, '28000', null, 'sin sesión tampoco');
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.set_period_rule('{"kind":"day_of_month","day":5}')$$, '42501', null, 'ni un miembro común');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.set_period_rule('{"kind":"manual"}')$$, '23514', null, 'no puede ser a mano');
select throws_ok($$select public.set_period_rule('{"kind":"day_of_month","day":40}')$$, '23514', null, 'ni un día que no existe');
select is((select period_rule from public.households), '{"kind":"day_of_month","day":25}'::jsonb, 'nada cambió');

select lives_ok($$select public.set_period_rule('{"kind":"week_of_month","week":"1","weekday":4}')$$, 'pasa al primer jueves');
select is((select period_rule from public.households), '{"kind":"week_of_month","week":"1","weekday":4}'::jsonb, 'queda guardado');
select results_eq($$select id, starts_on, ends_on from public.billing_cycles where seq <= 0 order by seq$$,
                  $$select id, starts_on, ends_on from before where seq <= 0 order by seq$$, 'el pasado y el actual no cambian');
select results_eq($$select id, seq from public.billing_cycles order by seq$$, $$select id, seq from before order by seq$$, 'conservan id y orden');
select is_empty($$select 1 from public.billing_cycles a join public.billing_cycles b on b.seq = a.seq + 1 where b.starts_on <> a.ends_on + 1$$, 'sin huecos ni cruces');
select ok((select ends_on - starts_on + 1 between 15 and 49 from public.billing_cycles where seq = 1), 'el de empalme dura entre 15 y 49 días');
select ok((select starts_on = private_rule.d from public.billing_cycles c,
             lateral (select min(x::date) d from generate_series(c.starts_on - 6, c.starts_on, interval '1 day') x
                       where extract(isodow from x) = 4 and extract(day from x) <= 7) private_rule where c.seq = 2), 'el siguiente ya empieza un primer jueves');
select is((select cycle_id from public.card_statements), pg_temp.m('c1'), 'los resúmenes siguen en su período');
select tests.as_owner();
select is((select count(*) from public.billing_cycles where household_id = pg_temp.m('20')), 0::bigint, 'el otro hogar no se toca');

-- Sin período que contenga hoy, se crea con la regla anterior y tampoco cambia.
delete from public.card_statements;
delete from public.billing_cycles where household_id = pg_temp.m('20');
select tests.as_user('00000000-0000-0000-0000-0000000000f1');
select lives_ok($$select public.set_period_rule('{"kind":"day_of_month","day":15}')$$, 'Zoe cambia el suyo sin períodos creados');
select is((select extract(day from starts_on)::int from public.billing_cycles), 1, 'el período en curso es el de la regla anterior');

-- Categorías
select tests.as_user('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$insert into public.categories (household_id, name) values (pg_temp.m('10'), 'Viajes')$$, '42501', null, 'un miembro común no crea categorías');
select tests.as_user('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$insert into public.categories (household_id, name) values (pg_temp.m('10'), 'Viajes')$$, 'la administradora sí');
select throws_ok($$insert into public.categories (household_id, name) values (pg_temp.m('10'), ' viajes ')$$, '23505', null, 'repetida sin distinguir mayúsculas');
select throws_ok($$insert into public.categories (household_id, name) values (pg_temp.m('20'), 'Viajes')$$, '42501', null, 'ni en otro hogar');
select lives_ok($$update public.categories set archived_at = now() where name = 'Viajes'$$, 'la archiva');
select lives_ok($$insert into public.categories (household_id, name) values (pg_temp.m('10'), 'VIAJES')$$, 'y el nombre queda libre');
select throws_ok($$update public.categories set archived_at = null where name = 'Viajes'$$, '23505', null, 'ya no se puede recuperar con el mismo nombre');

select * from finish();
rollback;
