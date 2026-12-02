-- Un miembro administra los medios que paga él o alguien a su cargo. Nada más.
begin;
select plan(26);
select tests.seed_home();
create function pg_temp.m(k text) returns uuid language sql immutable as $$select (k || '000000-0000-0000-0000-000000000000')::uuid$$;
create function pg_temp.u(k text) returns uuid language sql immutable as $$select ('00000000-0000-0000-0000-0000000000' || k)::uuid$$;
create function pg_temp.guardar(id uuid default null, name text default 'De Beto', payer uuid default pg_temp.m('1b'),
  closing jsonb default '{"kind":"day_of_month","day":20}', due jsonb default '{"kind":"day_of_month","day":5}',
  first_on date default current_date + 3, off smallint default 0) returns uuid language sql as $$
  select public.save_payment_method(id, name, payer, 'household_rule', null, true, closing, due, first_on, off)
$$;
create temp table r (k text, id uuid);
grant all on r to authenticated, anon;
grant execute on all functions in schema pg_temp to authenticated, anon;
create function pg_temp.r(k text) returns uuid language sql as $$select id from r where r.k = $1$$;
grant execute on function pg_temp.r(text) to authenticated, anon;

-- La abuela, sin la app, queda a cargo de Beto; el fondo sigue a cargo de Ana.
update public.household_members set guardian_member_id = pg_temp.m('1b') where id = pg_temp.m('1d');

select tests.as_user(pg_temp.u('a1'));
insert into r select 'ana', pg_temp.guardar(name => 'De Ana', payer => pg_temp.m('1a'));
insert into r select 'card_ana', public.save_card(null, pg_temp.r('ana'), pg_temp.m('1b'), 'Adicional de Beto', null, null);

select tests.as_user(pg_temp.u('b1'));
-- Crear
select lives_ok($$insert into r select 'beto', pg_temp.guardar()$$, 'crea el que paga él');
select is((select count(*) from public.card_statements where payment_method_id = pg_temp.r('beto')), 1::bigint, 'con su primer resumen');
select lives_ok($$insert into r select 'abuela', pg_temp.guardar(name => 'De la abuela', payer => pg_temp.m('1d'))$$, 'y el de alguien a su cargo');
select throws_ok($$select pg_temp.guardar(name => 'X', payer => pg_temp.m('1a'))$$, '42501', null, 'no pone a otro a pagar');
select throws_ok($$select pg_temp.guardar(name => 'X', payer => pg_temp.m('1e'))$$, '42501', null, 'ni a un fondo a cargo de otro');
select throws_ok($$select pg_temp.guardar(name => 'X', payer => pg_temp.m('2f'))$$, '42501', null, 'ni a alguien de otro hogar');
select throws_ok($$select pg_temp.guardar(name => 'X', payer => null, closing => null, due => null)$$, '42501', null, 'ni crea efectivo');
select throws_ok($$select pg_temp.guardar(name => 'de beto ')$$, '23505', null, 'repetir el pedido no lo duplica');

-- Editar
select lives_ok($$select pg_temp.guardar(id => pg_temp.r('beto'), name => 'Visa de Beto')$$, 'edita el suyo');
select lives_ok($$select pg_temp.guardar(id => pg_temp.r('beto'), name => 'Visa de Beto', payer => pg_temp.m('1d'))$$, 'y lo pasa a alguien a su cargo');
select lives_ok($$select pg_temp.guardar(id => pg_temp.r('beto'), name => 'Visa de Beto')$$, 'y vuelve');
select throws_ok($$select pg_temp.guardar(id => pg_temp.r('beto'), name => 'Visa de Beto', payer => pg_temp.m('1a'))$$, '42501', null, 'no se lo pasa a otro');
select throws_ok($$select pg_temp.guardar(id => pg_temp.r('beto'), name => 'Visa de Beto', payer => null, closing => null, due => null)$$, '42501', null, 'ni lo deja sin pagador');
select throws_ok($$select pg_temp.guardar(id => pg_temp.r('ana'), name => 'Mía')$$, '42501', null, 'no se queda con el de otro');
select throws_ok($$select pg_temp.guardar(id => pg_temp.m('da'), name => 'Mío')$$, '42501', null, 'ni con el que no tiene pagador');

-- Tarjetas
select lives_ok($$insert into r select 'card', public.save_card(null, pg_temp.r('beto'), pg_temp.m('1a'), 'Adicional', null, null)$$, 'agrega una adicional para otra persona');
select lives_ok($$select public.save_card(pg_temp.r('card'), pg_temp.r('beto'), pg_temp.m('1a'), 'De Ana', null, null)$$, 'y la cambia');
select throws_ok($$select public.save_card(null, pg_temp.r('ana'), pg_temp.m('1b'), 'Otra', null, null)$$, '42501', null, 'no agrega a la cuenta de otro');
select throws_ok($$select public.save_card(pg_temp.r('card_ana'), pg_temp.r('ana'), pg_temp.m('1b'), 'Otra', null, null)$$, '42501', null, 'ni cambia la que usa, si la paga otro');
select throws_ok($$select public.archive_card(pg_temp.r('card_ana'))$$, '42501', null, 'ni la archiva');
select lives_ok($$select public.archive_card(pg_temp.r('card'))$$, 'archiva la de su cuenta');

-- Archivar
select throws_ok($$select public.archive_payment_method(pg_temp.r('ana'))$$, '42501', null, 'no archiva el de otro');
select throws_ok($$select public.archive_payment_method(pg_temp.m('da'))$$, '42501', null, 'ni el que no tiene pagador');
select lives_ok($$select public.archive_payment_method(pg_temp.r('beto'))$$, 'archiva el suyo');
select tests.as_user(pg_temp.u('f1'));
select throws_ok($$select public.archive_payment_method(pg_temp.r('abuela'))$$, 'P0002', null, 'otro hogar no llega');
select tests.as_user(pg_temp.u('a1'));
select lives_ok($$select pg_temp.guardar(id => pg_temp.r('abuela'), name => 'De la abuela', payer => pg_temp.m('1d'))$$, 'quien administra sigue pudiendo con todos');

select * from finish();
rollback;
