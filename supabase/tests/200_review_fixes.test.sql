-- Lo que encontró la revisión de la fase 2: el período de hoy sin guardar nada, y nombres repetidos al editar.
begin;
select plan(13);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
create temp table r (k text, id uuid);
grant all on r to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;
create function pg_temp.r(k text) returns uuid language sql as $$select id from r where r.k = $1$$;
grant execute on function pg_temp.r(text) to authenticated, anon;

-- El período de hoy
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000009e', 'nueva@example.test');
select tests.as_user(pg_temp.u('9e'));
select public.create_household('Nueva', 'ARS', 2::smallint, 'America/Argentina/Buenos_Aires', '{"kind":"day_of_month","day":1}',
                               'private', 'equal', 'Caro', 1, '[]', array['Comida'], 'Efectivo');
-- Pasan 40 días sin que nadie guarde nada: el único período ya terminó.
select tests.as_owner();
update public.billing_cycles set starts_on = starts_on - 40, ends_on = ends_on - 40
 where household_id = (select household_id from public.household_members where user_id = pg_temp.u('9e'));
select tests.as_user(pg_temp.u('9e'));
select is((select count(*) from public.billing_cycles where current_date between starts_on and ends_on), 0::bigint, 'hoy no hay período guardado');
select ok((select starts_on <= current_date and ends_on >= current_date from public.current_period()), 'el período de hoy aparece al pedirlo');
select is((select count(*) from public.billing_cycles where current_date between starts_on and ends_on), 1::bigint, 'y queda guardado, uno solo');
select is((select count(*) from public.current_period()), 1::bigint, 'pedirlo de nuevo no crea otro');
select tests.as_user(null);
select throws_ok($$select * from public.current_period()$$, '28000', null, 'sin sesión no');
select tests.as_anon();
select throws_ok($$select * from public.current_period()$$, '42501', null, 'ni anónimo');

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
