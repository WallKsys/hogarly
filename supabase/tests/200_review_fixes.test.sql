-- Lo que encontró la revisión de la fase 2: nombres repetidos al editar.
begin;
select plan(7);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
create temp table r (k text, id uuid);
grant all on r to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;
create function pg_temp.r(k text) returns uuid language sql as $$select id from r where r.k = $1$$;
grant execute on function pg_temp.r(text) to authenticated, anon;

-- El período de hoy sin guardar nada pasó a `api` (currentPeriod): sus casos están en
-- supabase/functions/api/ops/household.test.ts.

-- Nombres repetidos al editar
select tests.as_user(pg_temp.u('a1'));
insert into r select 'visa', public.save_payment_method(null, 'Banco Uno', pg_temp.m('1a'), 'household_rule', null, false, null, null, null, null);
insert into r select 'master', public.save_payment_method(null, 'Banco Dos', pg_temp.m('1a'), 'household_rule', null, false, null, null, null, null);
select throws_ok($$select public.save_payment_method(pg_temp.r('master'), ' banco uno ', pg_temp.m('1a'), 'household_rule', null, false, null, null, null, null)$$,
                 '23505', null, 'renombrar un medio con el nombre de otro');
select lives_ok($$select public.save_payment_method(pg_temp.r('visa'), 'BANCO UNO', pg_temp.m('1a'), 'household_rule', null, false, null, null, null, null)$$,
                'cambiarle las mayúsculas al propio, sí');
select tests.as_owner();
update public.payment_methods set archived_at = now() where id = pg_temp.r('master');
select tests.as_user(pg_temp.u('a1'));
insert into r select 'amex', public.save_payment_method(null, 'Amex', pg_temp.m('1a'), 'household_rule', null, false, null, null, null, null);
select lives_ok($$select public.save_payment_method(pg_temp.r('amex'), 'Banco Dos', pg_temp.m('1a'), 'household_rule', null, false, null, null, null, null)$$,
                'el nombre de uno archivado queda libre');
insert into r select 'titular', public.save_card(null, pg_temp.r('visa'), pg_temp.m('1a'), 'Titular', null, null);
insert into r select 'otra', public.save_card(null, pg_temp.r('visa'), pg_temp.m('1a'), 'Otra', null, null);
select throws_ok($$select public.save_card(pg_temp.r('otra'), pg_temp.r('visa'), pg_temp.m('1a'), 'titular', null, null)$$,
                 '23505', null, 'renombrar una tarjeta como otra del mismo titular');
select lives_ok($$select public.save_card(pg_temp.r('otra'), pg_temp.r('visa'), pg_temp.m('1b'), 'Titular', null, null)$$,
                'con otro titular, sí');
select throws_ok($$select public.save_card(pg_temp.r('otra'), pg_temp.r('visa'), pg_temp.m('1a'), 'Titular', null, null)$$,
                 '23505', null, 'ni pasándosela al titular de la otra');
select lives_ok($$select public.save_card(pg_temp.r('titular'), pg_temp.r('visa'), pg_temp.m('1a'), 'TITULAR', null, null)$$,
                'cambiarle las mayúsculas a la propia, sí');

select * from finish();
rollback;
